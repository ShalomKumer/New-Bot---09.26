import {
  AppError,
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import { UserModel } from '../../users/user.model.js';
import { AddPasswordGrantModel } from '../../auth/add-password/grant.model.js';
import { findAddPasswordGrant, spendAddPasswordGrant } from '../../auth/add-password/grant.js';
import type { RequestMeta, SessionIssuer } from '../../auth/auth.service.js';
import type { IssuedTokens } from '../../auth/session/cookies.js';
import { hashPassword, passwordContainsEmail } from '../../auth/password/password.js';
import { passwordAddedEmail } from '../../auth/password/password-added-email.js';
import { revokeAllSessions } from '../../auth/session/sessions.js';
import { AccountChangedError } from '../../users/user.errors.js';

/** The account has a password already: there is nothing to add (changing it is another action). */
export class PasswordAlreadySetError extends ConflictError {
  constructor() {
    super('This account already has a password', 'PASSWORD_ALREADY_SET');
  }
}

/**
 * The browser holds no live proof that Google was just shown again for this account: the grant is
 * missing, expired, already used, someone else's, or from before the account's sessions last ended.
 * The page answers by sending the person through Google once more.
 */
export class ReauthenticationRequiredError extends AppError {
  constructor() {
    super('Sign in with Google again to add a password', 403, 'REAUTH_REQUIRED');
  }
}

export interface AddPasswordService {
  /**
   * Gives an account that signs in with Google only its first password, and ends every session of
   * the account - this browser's too. It returns a FRESH session for this browser, so whoever added
   * the password stays signed in here and nowhere else.
   *
   * `grantToken` is the cookie issued by a Google round trip made for this very account just now.
   * A session on its own is not enough: it could be a stolen one.
   */
  add(
    userId: string,
    grantToken: string | undefined,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<IssuedTokens>;
}

export interface AddPasswordDependencies {
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly sessions: SessionIssuer;
}

/** Builds the service that gives a Google-only account its first password, on the strength of a single-use grant. */
export const createAddPasswordService = ({
  logger,
  mailer,
  sessions,
}: AddPasswordDependencies): AddPasswordService => {
  const audit = createAuditService(logger);

  return {
    async add(userId, grantToken, newPassword, meta) {
      const fail = (reason: string): void => {
        audit.record({
          action: 'account.password_add',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
      };

      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      if (typeof user.passwordHash === 'string') {
        fail('password_already_set');
        throw new PasswordAlreadySetError();
      }

      // The proof comes before anything else is looked at: no grant, no further answers.
      const grant = await findAddPasswordGrant(grantToken);
      if (
        grant === null ||
        !grant.userId.equals(user._id) ||
        grant.sessionVersion !== user.sessionVersion ||
        grant.usedAt !== undefined ||
        grant.expiresAt <= new Date()
      ) {
        fail('no_grant');
        throw new ReauthenticationRequiredError();
      }

      // The one rule the request schema cannot check by itself: it does not know the address.
      // Before the grant is spent: a refused password costs the person nothing but a retry.
      if (passwordContainsEmail(newPassword, user.email)) {
        fail('contains_email');
        throw new ValidationError([
          { path: 'newPassword', message: 'must not contain your email address' },
        ]);
      }
      const passwordHash = await hashPassword(newPassword);

      // One grant, one password: spent atomically, so two requests racing with the same cookie
      // cannot both go on.
      if (!(await spendAddPasswordGrant(grant._id, new Date()))) {
        fail('grant_spent');
        throw new ReauthenticationRequiredError();
      }

      // One write: the password and the session version move together, and only if the account is
      // still the one that was checked above - still without a password, still the same version.
      const updated = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          status: 'active',
          sessionVersion: user.sessionVersion,
          passwordHash: { $not: { $type: 'string' } },
        },
        { $set: { passwordHash }, $inc: { sessionVersion: 1 } },
        { returnDocument: 'after' },
      );
      if (updated === null) {
        fail('changed_meanwhile');
        throw new AccountChangedError();
      }

      // The password is in, so the record and the owner's email come first (see changePassword).
      audit.record({
        action: 'account.password_add',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const addedAt = new Date();
      void Promise.resolve()
        .then(() =>
          mailer.send(
            passwordAddedEmail({ email: user.email, displayName: user.displayName }, addedAt),
          ),
        )
        .catch((error: unknown) => {
          logger.error({ err: error, userId }, 'Failed to send the password-added email');
        });

      await revokeAllSessions(userId);
      // Whatever grant is still waiting belonged to the account as it was.
      await AddPasswordGrantModel.deleteMany({ userId: user._id });
      return sessions.issueSession(updated, meta);
    },
  };
};
