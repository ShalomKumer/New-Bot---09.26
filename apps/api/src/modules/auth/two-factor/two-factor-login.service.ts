import { AppError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import { createAuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import {
  toPublicUser,
  type AuthResult,
  type RequestMeta,
  type SessionIssuer,
} from '../auth.service.js';
import { findChallenge, spendChallenge } from './challenge.js';
import { refusalReason, type TwoFactorService } from './two-factor.service.js';

/**
 * One error for every challenge that cannot be used - none, unknown, expired, spent, or belonging to
 * an account that changed since. Telling them apart would tell a caller which tokens exist. The web
 * app answers it by sending the person back to the password page.
 */
export class SignInExpiredError extends AppError {
  constructor() {
    super('This sign-in has expired. Start again', 400, 'SIGN_IN_EXPIRED');
  }
}

export interface TwoFactorLoginService {
  /**
   * The second step of a sign-in: turns a challenge and a right code into a session. The challenge
   * is spent only by a right code (a wrong one can be retried until the code lock closes), and
   * spent atomically - one challenge, one session.
   */
  complete(
    challengeToken: string | undefined,
    code: string,
    meta: RequestMeta,
  ): Promise<AuthResult>;
}

export const createTwoFactorLoginService = ({
  logger,
  twoFactor,
  sessions,
}: {
  logger: Logger;
  twoFactor: TwoFactorService;
  sessions: SessionIssuer;
}): TwoFactorLoginService => {
  const audit = createAuditService(logger);

  return {
    async complete(challengeToken, code, meta) {
      const record = (outcome: 'success' | 'failure', actorUserId?: string, reason?: string) => {
        audit.record({
          action: 'auth.two_factor_login',
          outcome,
          ...(actorUserId !== undefined ? { actorUserId } : {}),
          ip: meta.ip,
          userAgent: meta.userAgent,
          ...(reason !== undefined ? { metadata: { reason } } : {}),
        });
      };
      const fail = (reason: string, actorUserId?: string): never => {
        record('failure', actorUserId, reason);
        throw new SignInExpiredError();
      };

      const now = new Date();
      const challenge = await findChallenge(challengeToken);
      if (challenge === null) return fail('unknown');
      const userId = challenge.userId.toString();
      if (challenge.usedAt instanceof Date) return fail('used', userId);
      if (challenge.expiresAt.getTime() <= now.getTime()) return fail('expired', userId);

      const user = await UserModel.findById(challenge.userId);
      if (user === null) return fail('unknown_user', userId);
      if (user.status !== 'active') return fail('suspended', userId);
      if (!user.twoFactorEnabled) return fail('two_factor_off', userId);
      // A password change or reset, or turning two-factor on or off, moved the version.
      if (user.sessionVersion !== challenge.sessionVersion) return fail('account_changed', userId);

      try {
        await twoFactor.verifyCode(user._id, code);
      } catch (error) {
        const reason = refusalReason(error);
        if (reason !== null) record('failure', userId, reason);
        throw error;
      }

      if (!(await spendChallenge(challenge._id, now))) return fail('used', userId);

      await UserModel.updateOne({ _id: user._id }, { $set: { lastLoginAt: now } });
      record('success', userId);

      const tokens = await sessions.issueSession(user, meta);
      return { user: toPublicUser(user), tokens };
    },
  };
};
