import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import { isDuplicateKeyOn } from '../../../platform/db/mongo-errors.js';
import type { Env } from '../../../platform/env.js';
import {
  AppError,
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { Mailer } from '../../../platform/mail/mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import {
  toPublicUser,
  type PublicUser,
  type RequestMeta,
  type SessionIssuer,
} from '../../auth/auth.service.js';
import type { IssuedTokens } from '../../auth/cookies.js';
import { EmailVerificationTokenModel } from '../../auth/email-verification/email-verification-token.model.js';
import { PasswordResetTokenModel } from '../../auth/password-reset/password-reset-token.model.js';
import { revokeAllSessions } from '../../auth/sessions.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import type { RequestEmailChangeInput } from '../account.schemas.js';
import { AccountChangedError } from '../account.service.js';
import { proveCurrentPassword } from '../current-password.js';
import { emailChangeConfirmEmail, emailChangedEmail } from './email-change-emails.js';
import { EmailChangeTokenModel } from './email-change-token.model.js';
import { EmailChangeUndoTokenModel } from './email-change-undo-token.model.js';

/** Short on purpose, like the reset link: a link that moves the account's address is worth stealing. */
export const EMAIL_CHANGE_TTL_MINUTES = 60;
/**
 * How long the "this was not me" link in the old address's mail works. Long on purpose, unlike the
 * links above: the person it is for may not read that inbox for days, and the change it undoes is
 * the one that locked them out. (The change form, `EmailRow.tsx`, says "7 days": keep them in step.)
 */
export const EMAIL_CHANGE_UNDO_TTL_DAYS = 7;
/** Minimum gap between two email-change mails for the same account. */
export const EMAIL_CHANGE_COOLDOWN_SECONDS = 60;

/** The address belongs to another account. Same code as registering with it. */
export class EmailTakenError extends ConflictError {
  constructor() {
    super('An account with this email already exists', 'EMAIL_TAKEN');
  }
}

/**
 * One error for every kind of bad link - unknown, expired, already used, another account's, from
 * before the sessions ended or the address changed. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidEmailChangeTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_EMAIL_CHANGE_TOKEN');
  }
}

export class EmailChangeCooldownError extends AppError {
  constructor() {
    super(
      'A confirmation email was sent a moment ago; please wait before asking again',
      429,
      'EMAIL_CHANGE_COOLDOWN',
    );
  }
}

/** The mailer refused the confirmation email: nothing was kept, and the person can simply ask again. */
export class EmailChangeNotSentError extends AppError {
  constructor() {
    super('The confirmation email could not be sent. Try again', 503, 'EMAIL_NOT_SENT');
  }
}

export interface EmailChangeService {
  /**
   * Asks for the address of the signed-in account to be changed. It proves the person the way a
   * password change does (the current password on the login lock, and the code when two-factor is
   * on), then emails a single-use link to the NEW address. Nothing about the account changes yet.
   * Returns the address the link went to.
   */
  request(
    userId: string,
    input: RequestEmailChangeInput,
    meta: RequestMeta,
  ): Promise<{ readonly pendingEmail: string }>;
  /**
   * Redeems the link for the SIGNED-IN account it was issued to: the address changes and counts as
   * verified (the link proves the inbox), every session of the account ends - this browser's too -
   * and a fresh one is returned for this browser, as after a password change.
   */
  confirm(
    userId: string,
    token: string,
    meta: RequestMeta,
  ): Promise<{ readonly user: PublicUser; readonly tokens: IssuedTokens }>;
}

export interface EmailChangeDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
  readonly sessions: SessionIssuer;
  readonly twoFactor: TwoFactorService;
}

export const createEmailChangeService = ({
  env,
  logger,
  mailer,
  sessions,
  twoFactor,
}: EmailChangeDependencies): EmailChangeService => {
  const audit = createAuditService(logger);

  /** Always our own web app - never a host taken from the request. */
  const confirmUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/account/confirm-email?token=${encodeURIComponent(token)}`;

  /** Always our own web app. The token is in the fragment, which no server ever sees (like a reset link). */
  const undoUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/undo-email-change#token=${encodeURIComponent(token)}`;

  return {
    async request(userId, input, meta) {
      const fail = (reason: string, extra: Record<string, unknown> = {}): void => {
        audit.record({
          action: 'account.email_change_request',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason, ...extra },
        });
      };

      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      // An account with two-factor on needs its code too: asked for before anything is counted.
      if (user.twoFactorEnabled && input.twoFactorCode === undefined) {
        fail('two_factor_code_required');
        throw new TwoFactorCodeRequiredError();
      }

      // The same lock as the login page: a stolen session is no faster at guessing than a stranger.
      // A Google-only account has no password to prove, so it is refused here (`NO_PASSWORD`): it adds
      // one first (docs/account.md, "Google-only accounts").
      await proveCurrentPassword(user, input.currentPassword, fail);

      // The checks that need no code, before one is spent on a request that cannot go through.
      if (input.newEmail === user.email) {
        fail('same_email');
        throw new ValidationError([
          { path: 'newEmail', message: 'must differ from your current address' },
        ]);
      }
      if ((await UserModel.exists({ email: input.newEmail })) !== null) {
        fail('email_taken');
        throw new EmailTakenError();
      }
      // The cooldown is one atomic claim, made BEFORE the code is looked at: two requests at the same
      // moment cannot both pass it, and the one that loses it has spent no code. Anything that goes wrong
      // from here gives the claim back, so a refused code or a mail that did not leave does not lock the
      // person out for a minute. (A code that was accepted stays spent, though: with two-factor on, a
      // mail that did not leave costs the code - the next one from the app, or one of the ten.)
      // nothing but a retry.
      const now = new Date();
      const claimed = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          status: 'active',
          sessionVersion: user.sessionVersion,
          $or: [
            { emailChangeSentAt: null },
            {
              emailChangeSentAt: {
                $lte: new Date(now.getTime() - EMAIL_CHANGE_COOLDOWN_SECONDS * 1000),
              },
            },
          ],
        },
        { $set: { emailChangeSentAt: now } },
      );
      if (claimed === null) {
        // Either the cooldown holds or the account moved under this request (a reset, a sign-out of the
        // other devices, two-factor on or off): only the first is "wait a minute".
        const unchanged = await UserModel.exists({
          _id: user._id,
          status: 'active',
          sessionVersion: user.sessionVersion,
        });
        if (unchanged === null) {
          fail('changed_meanwhile');
          throw new AccountChangedError();
        }
        fail('cooldown');
        throw new EmailChangeCooldownError();
      }
      // Undoes this request: the claim first (it is what would lock the person out), then the link it
      // made, by its own hash. (An older link of the account goes when this request makes its own: asking
      // again replaces it, and a request that fails after that leaves none.) Nothing here may hide the
      // error that brought us here.
      const giveBack = async (tokenHash?: string): Promise<void> => {
        try {
          await UserModel.updateOne(
            { _id: user._id, emailChangeSentAt: now },
            { $unset: { emailChangeSentAt: 1 } },
          );
          if (tokenHash !== undefined) await EmailChangeTokenModel.deleteOne({ tokenHash });
        } catch (error) {
          logger.error({ err: error, userId }, 'Failed to undo an email-change request');
        }
      };

      // The second factor, last of the checks: a code is spent only on a request that can go through.
      const { twoFactorCode } = input;
      if (user.twoFactorEnabled && twoFactorCode !== undefined) {
        try {
          await auditingRefusal(() => twoFactor.verifyCode(user._id, twoFactorCode), fail);
        } catch (error) {
          await giveBack();
          throw error;
        }
      }

      const token = randomUrlSafeToken(32);
      const tokenHash = sha256Hex(token);
      try {
        // Only the newest link works: a stale one in an older email must die now.
        await EmailChangeTokenModel.deleteMany({ userId: user._id });
        await EmailChangeTokenModel.create({
          userId: user._id,
          tokenHash,
          fromEmail: user.email,
          newEmail: input.newEmail,
          sessionVersion: user.sessionVersion,
          expiresAt: new Date(now.getTime() + EMAIL_CHANGE_TTL_MINUTES * 60 * 1000),
        });
      } catch (error) {
        await giveBack(tokenHash);
        throw error;
      }

      try {
        await mailer.send(
          emailChangeConfirmEmail(input.newEmail, confirmUrl(token), EMAIL_CHANGE_TTL_MINUTES),
        );
      } catch (error) {
        // A link nobody received is worth nothing, and the person should be able to ask again at once.
        logger.error({ err: error, userId }, 'Failed to send the email-change confirmation');
        await giveBack(tokenHash);
        fail('mail_failed');
        throw new EmailChangeNotSentError();
      }

      audit.record({
        action: 'account.email_change_request',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { pendingEmail: input.newEmail };
    },

    async confirm(userId, token, meta) {
      const fail = (reason: string): never => {
        audit.record({
          action: 'account.email_change',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new InvalidEmailChangeTokenError();
      };

      const user = await UserModel.findById(userId);
      if (user === null || user.status !== 'active') throw new UnauthorizedError();

      const now = new Date();
      const stored = await EmailChangeTokenModel.findOne({ tokenHash: sha256Hex(token) });
      if (stored === null) return fail('unknown');
      if (!stored.userId.equals(user._id)) return fail('wrong_user');
      if (stored.usedAt instanceof Date) return fail('used');
      if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired');
      if (stored.fromEmail !== user.email) return fail('email_changed');
      if (stored.sessionVersion !== user.sessionVersion) return fail('sessions_ended');

      // Atomic: two concurrent redemptions of one link cannot both succeed.
      const consumed = await EmailChangeTokenModel.findOneAndUpdate(
        { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      if (consumed === null) return fail('used');

      // The owner's way back, made BEFORE the address moves so that no change exists without it: if
      // the write below does not happen the row is dropped again. Only for an address that was
      // verified - an unverified one may be a typo that belongs to a stranger, who gets no mail.
      const undo = user.emailVerified ? { token: randomUrlSafeToken(32) } : undefined;
      const dropUndo = async (): Promise<void> => {
        if (undo === undefined) return;
        await EmailChangeUndoTokenModel.deleteOne({ tokenHash: sha256Hex(undo.token) }).catch(
          (undoError: unknown) => {
            logger.error({ err: undoError, userId }, 'Failed to drop an unused undo link');
          },
        );
      };

      // One write: the address and the session version move together, and only if the account is
      // still the one the link was asked for. The unique index is the last word on the address: it
      // may have been taken since the request.
      let updated;
      try {
        if (undo !== undefined) {
          await EmailChangeUndoTokenModel.create({
            userId: user._id,
            tokenHash: sha256Hex(undo.token),
            restoreEmail: stored.fromEmail,
            hadGoogle: typeof user.googleId === 'string',
            expiresAt: new Date(now.getTime() + EMAIL_CHANGE_UNDO_TTL_DAYS * 24 * 60 * 60 * 1000),
          });
        }
        updated = await UserModel.findOneAndUpdate(
          {
            _id: user._id,
            status: 'active',
            email: stored.fromEmail,
            sessionVersion: stored.sessionVersion,
          },
          {
            $set: { email: stored.newEmail, emailVerified: true },
            $inc: { sessionVersion: 1 },
            $unset: { emailChangeSentAt: 1 },
          },
          { returnDocument: 'after' },
        );
      } catch (error) {
        await dropUndo();
        if (isDuplicateKeyOn(error, 'email')) {
          // Said plainly, unlike a bad link: the person asked for this address and typed their own
          // password for it, so there is nothing to hide - and the only way on is another address.
          audit.record({
            action: 'account.email_change',
            outcome: 'failure',
            actorUserId: userId,
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'email_taken_meanwhile' },
          });
          throw new EmailTakenError();
        }
        // The account was not touched (the write threw): the link is still good, and the person is
        // told to try again - so it must not stay spent.
        await EmailChangeTokenModel.updateOne({ _id: stored._id }, { $unset: { usedAt: 1 } }).catch(
          (undoError: unknown) => {
            logger.error({ err: undoError, userId }, 'Failed to un-spend an email-change link');
          },
        );
        throw error;
      }
      if (updated === null) {
        await dropUndo();
        audit.record({
          action: 'account.email_change',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'changed_meanwhile' },
        });
        throw new AccountChangedError();
      }

      // The address has changed, so the record and the old owner's email come first: if one of the
      // steps below fails, the change is still on the record and the owner still hears of it.
      audit.record({
        action: 'account.email_change',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { from: stored.fromEmail, to: stored.newEmail },
      });
      // Only an address that was verified is written to: an unverified one may be a typo that
      // belongs to a stranger. The mail carries the way back (the undo link).
      if (undo !== undefined) {
        void Promise.resolve()
          .then(() =>
            mailer.send(
              emailChangedEmail(
                { email: stored.fromEmail, displayName: user.displayName },
                stored.newEmail,
                undoUrl(undo.token),
                EMAIL_CHANGE_UNDO_TTL_DAYS,
              ),
            ),
          )
          .catch((error: unknown) => {
            logger.error({ err: error, userId }, 'Failed to send the email-changed email');
          });
      }

      await revokeAllSessions(userId);
      // Every link asked for under the old address - to verify it, to reset a password, to change it
      // again - is dead with it.
      await Promise.all([
        EmailChangeTokenModel.deleteMany({ userId: user._id }),
        EmailVerificationTokenModel.deleteMany({ userId: user._id }),
        PasswordResetTokenModel.deleteMany({ userId: user._id }),
      ]);
      return { user: toPublicUser(updated), tokens: await sessions.issueSession(updated, meta) };
    },
  };
};
