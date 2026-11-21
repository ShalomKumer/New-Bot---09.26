import { sha256Hex } from '../../../../platform/crypto/random-token.js';
import { ValidationError } from '../../../../platform/http/errors.js';
import type { Logger } from '../../../../platform/logger.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import { UserModel } from '../../../users/user.model.js';
import type { RequestMeta } from '../../auth.types.js';
import { passwordChangedEmail } from '../../password/password-changed-email.js';
import { hashPassword, passwordContainsEmail } from '../../password/password.js';
import { revokeAllSessions } from '../../session/sessions.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../two-factor/two-factor.service.js';
import { InvalidResetTokenError } from '../password-reset.errors.js';
import { PasswordResetTokenModel } from '../password-reset-token.model.js';

export interface ResetPasswordDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly twoFactor: TwoFactorService;
}

/**
 * Redeems a reset link and sets the new password: the link is checked, the second factor is asked for before the link
 * is spent, the link is consumed atomically, and the password and the session version move in one write. Every session
 * of the account ends with it; nobody is signed in.
 */
export const createResetPassword =
  ({ audit, logger, mailer, twoFactor }: ResetPasswordDependencies) =>
  async (
    token: string,
    password: string,
    twoFactorCode: string | undefined,
    meta: RequestMeta,
  ): Promise<void> => {
    const fail = (reason: string, actorUserId?: string): never => {
      audit.record({
        action: 'auth.password_reset',
        outcome: 'failure',
        ...(actorUserId !== undefined ? { actorUserId } : {}),
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
      throw new InvalidResetTokenError();
    };

    const now = new Date();
    const stored = await PasswordResetTokenModel.findOne({ tokenHash: sha256Hex(token) });
    if (stored === null) return fail('unknown');
    const userId = stored.userId.toString();
    if (stored.usedAt instanceof Date) return fail('used', userId);
    if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired', userId);

    const user = await UserModel.findById(stored.userId);
    if (user === null) return fail('unknown_user', userId);
    if (user.status !== 'active') return fail('suspended', userId);
    if (stored.email !== user.email) return fail('email_changed', userId);

    // Checked before the link is spent, so a refused password costs the user nothing.
    if (passwordContainsEmail(password, user.email)) {
      throw new ValidationError([
        { path: 'password', message: 'must not contain your email address' },
      ]);
    }

    // The second factor, after the cheap checks and before the link is spent. The link holder is at
    // least the mailbox owner, so these answers are specific - they say what to do next.
    if (user.twoFactorEnabled) {
      if (twoFactorCode === undefined) {
        audit.record({
          action: 'auth.password_reset',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'two_factor_code_required' },
        });
        throw new TwoFactorCodeRequiredError();
      }
      await auditingRefusal(
        () => twoFactor.verifyCode(user._id, twoFactorCode),
        (reason) =>
          audit.record({
            action: 'auth.password_reset',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason },
          }),
      );
    }
    const passwordHash = await hashPassword(password);

    // Atomic: two concurrent redemptions of one link cannot both succeed.
    const consumed = await PasswordResetTokenModel.findOneAndUpdate(
      { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
      { $set: { usedAt: now } },
    );
    if (consumed === null) return fail('used', userId);

    // The password and the session version move in ONE write: from here on, no access token
    // minted before this moment passes `requireAuth`, and no refresh session that started before it
    // passes `refresh` (each carries the version it started under). The sweep below also revokes the
    // rows; `refresh` creates the new session before it retires the old one, so a refresh racing
    // this either fails or leaves a session the sweep revokes. The filter repeats the checks made
    // before the hash: the account may have been suspended, or its address changed, meanwhile.
    const written = await UserModel.updateOne(
      { _id: user._id, status: 'active', email: stored.email },
      {
        $set: { passwordHash, emailVerified: true, failedLoginCount: 0 },
        $unset: { lockedUntil: 1 },
        $inc: { sessionVersion: 1 },
      },
    );
    if (written.matchedCount === 0) return fail('changed_meanwhile', userId);
    await revokeAllSessions(user._id, now);
    await PasswordResetTokenModel.deleteMany({ userId: user._id });

    audit.record({
      action: 'auth.password_reset',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    // The password is already changed: a mail outage - or a mailer that hangs, or one that throws
    // before it even returns a promise - must neither hold the answer nor turn it into a failure.
    void Promise.resolve()
      .then(() =>
        mailer.send(
          passwordChangedEmail({ email: user.email, displayName: user.displayName }, now),
        ),
      )
      .catch((error: unknown) => {
        logger.error({ err: error, userId }, 'Failed to send the password-changed email');
      });
  };
