import { sha256Hex } from '../../../platform/crypto/random-token.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import { AppError, ValidationError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.service.js';
import { EmailVerificationTokenModel } from '../../auth/email-verification/email-verification-token.model.js';
import { passwordChangedEmail } from '../../auth/password/password-changed-email.js';
import { PasswordResetTokenModel } from '../../auth/password-reset/password-reset-token.model.js';
import { hashPassword, passwordContainsEmail } from '../../auth/password/password.js';
import { revokeAllSessions } from '../../auth/session/sessions.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import { AccountChangedError, EmailTakenError } from '../../users/user.errors.js';
import { emailChangeUndoneEmail } from './email-change-emails.js';
import { EmailChangeTokenModel } from './email-change-token.model.js';
import { EmailChangeUndoTokenModel } from './email-change-undo-token.model.js';

/**
 * One error for every kind of bad link - unknown, expired, already used, for an account that can no
 * longer sign in, or for an address the account already has. Telling them apart would let a caller
 * probe which tokens exist.
 */
export class InvalidEmailChangeUndoTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_EMAIL_CHANGE_UNDO_TOKEN');
  }
}

export interface EmailChangeUndoService {
  /**
   * Redeems the "this was not me" link from the old address's mail, WITHOUT a session: whoever holds
   * the account now is not the owner. It puts the old address back (verified - the link reached the
   * inbox), sets the password the person chose in the same write, ends every session of the account,
   * and kills every other link the account had. It signs nobody in.
   *
   * An account with two-factor on needs its code too, asked for before the link is spent: the link
   * alone is a mailbox, which is what two-factor is meant not to be enough.
   */
  undo(
    token: string,
    password: string,
    twoFactorCode: string | undefined,
    meta: RequestMeta,
  ): Promise<void>;
}

export interface EmailChangeUndoDependencies {
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly twoFactor: TwoFactorService;
}

/** Builds the service behind the "this was not me" link: it puts the old address back and chooses a new password in the same write. */
export const createEmailChangeUndoService = ({
  logger,
  mailer,
  twoFactor,
}: EmailChangeUndoDependencies): EmailChangeUndoService => {
  const audit = createAuditService(logger);

  return {
    async undo(token, password, twoFactorCode, meta) {
      /** The record of a refusal, with its reason - for us, never for the client. */
      const refused = (reason: string, actorUserId?: string): void => {
        audit.record({
          action: 'account.email_change_undo',
          outcome: 'failure',
          ...(actorUserId !== undefined ? { actorUserId } : {}),
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
      };
      const fail = (reason: string, actorUserId?: string): never => {
        refused(reason, actorUserId);
        throw new InvalidEmailChangeUndoTokenError();
      };

      const now = new Date();
      const stored = await EmailChangeUndoTokenModel.findOne({ tokenHash: sha256Hex(token) });
      if (stored === null) return fail('unknown');
      const userId = stored.userId.toString();
      if (stored.usedAt instanceof Date) return fail('used', userId);
      if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired', userId);

      const user = await UserModel.findById(stored.userId);
      if (user === null) return fail('unknown_user', userId);
      if (user.status !== 'active') return fail('suspended', userId);
      // Nothing to put back: the account is at that address already (a later change brought it back).
      if (user.email === stored.restoreEmail) return fail('already_there', userId);

      // Checked before the link is spent, so a refused password costs the person nothing.
      if (passwordContainsEmail(password, stored.restoreEmail)) {
        throw new ValidationError([
          { path: 'password', message: 'must not contain your email address' },
        ]);
      }

      // Another account has the address now (it registered with Google while the link was out): said
      // plainly - whoever holds this link reads that inbox - and BEFORE a code is spent on it.
      if ((await UserModel.exists({ email: stored.restoreEmail })) !== null) {
        refused('email_taken', userId);
        throw new EmailTakenError();
      }

      // The second factor, after the cheap checks and before the link is spent. The link holder is at
      // least the owner of the old mailbox, so these answers are specific - they say what to do next.
      if (user.twoFactorEnabled) {
        if (twoFactorCode === undefined) {
          refused('two_factor_code_required', userId);
          throw new TwoFactorCodeRequiredError();
        }
        await auditingRefusal(
          () => twoFactor.verifyCode(user._id, twoFactorCode),
          (reason) => refused(reason, userId),
        );
      }
      const passwordHash = await hashPassword(password);

      // Atomic: two concurrent redemptions of one link cannot both succeed.
      const consumed = await EmailChangeUndoTokenModel.findOneAndUpdate(
        { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      if (consumed === null) return fail('used', userId);

      // The account was not touched if the write below does not happen: the link is still good, so
      // it must not stay spent.
      const unspend = async (): Promise<void> => {
        await EmailChangeUndoTokenModel.updateOne(
          { _id: stored._id },
          { $unset: { usedAt: 1 } },
        ).catch((undoError: unknown) => {
          logger.error({ err: undoError, userId }, 'Failed to un-spend an email-change undo link');
        });
      };

      // One write: the address, the password and the session version move together, only if the
      // account is still the one that was checked above (it may have changed address, or been
      // suspended, while the password was hashed). A Google sign-in that was not linked when the
      // address changed was linked by whoever changed it: it goes.
      let written;
      try {
        written = await UserModel.updateOne(
          {
            _id: user._id,
            status: 'active',
            email: user.email,
            // Two-factor turned on while the password was hashed would have gone unasked.
            twoFactorEnabled: user.twoFactorEnabled ? true : { $ne: true },
          },
          {
            $set: {
              email: stored.restoreEmail,
              emailVerified: true,
              passwordHash,
              failedLoginCount: 0,
            },
            $unset: {
              lockedUntil: 1,
              emailChangeSentAt: 1,
              ...(stored.hadGoogle ? {} : { googleId: 1 }),
            },
            $inc: { sessionVersion: 1 },
          },
        );
      } catch (error) {
        await unspend();
        if (isDuplicateKeyOn(error, 'email')) {
          // Said plainly: whoever holds this link reads the old mailbox, so there is nothing to hide.
          refused('email_taken_meanwhile', userId);
          throw new EmailTakenError();
        }
        throw error;
      }
      if (written.matchedCount === 0) {
        await unspend();
        refused('changed_meanwhile', userId);
        throw new AccountChangedError();
      }

      // The record and the two mails come first: if a step below fails, the change is still on the
      // record and both addresses still hear of it.
      audit.record({
        action: 'account.email_change_undo',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: {
          from: user.email,
          to: stored.restoreEmail,
          // A Google sign-in linked after the change is taken off (docs/account.md).
          googleUnlinked: !stored.hadGoogle && typeof user.googleId === 'string',
        },
      });
      const notify = (message: Parameters<LetterMailer['send']>[0], what: string): void => {
        void Promise.resolve()
          .then(() => mailer.send(message))
          .catch((error: unknown) => {
            logger.error({ err: error, userId }, `Failed to send the ${what} email`);
          });
      };
      // The address that was taken off the account hears it (only a verified one: an unverified one
      // may belong to a stranger), and the restored one hears that the password changed.
      if (user.emailVerified) {
        notify(
          emailChangeUndoneEmail(
            { email: user.email, displayName: user.displayName },
            stored.restoreEmail,
            now,
          ),
          'email-change-undone',
        );
      }
      notify(
        passwordChangedEmail({ email: stored.restoreEmail, displayName: user.displayName }, now),
        'password-changed',
      );

      await revokeAllSessions(user._id, now);
      // This link and every LATER undo link of the account die with it, and every other kind of link
      // asked for under the address that was just taken off. An EARLIER undo link survives: a later
      // one in a chain was mailed to an address whoever made the chain may control, and must not be a
      // way to cancel the owner's (A->B->C, then the link mailed to B, would otherwise erase A's).
      await Promise.all([
        EmailChangeUndoTokenModel.deleteMany({
          userId: user._id,
          createdAt: { $gte: stored.createdAt },
        }),
        EmailChangeTokenModel.deleteMany({ userId: user._id }),
        EmailVerificationTokenModel.deleteMany({ userId: user._id }),
        PasswordResetTokenModel.deleteMany({ userId: user._id }),
      ]);
    },
  };
};
