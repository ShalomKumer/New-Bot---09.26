import { randomUrlSafeToken, sha256Hex } from '../../../../platform/crypto/random-token.js';
import { isDuplicateKeyOn } from '../../../../platform/db/mongo-errors.js';
import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { Logger } from '../../../../platform/logger.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import type { PublicUser, RequestMeta, SessionIssuer } from '../../../auth/auth.types.js';
import { EmailVerificationTokenModel } from '../../../auth/email-verification/email-verification-token.model.js';
import { PasswordResetTokenModel } from '../../../auth/password-reset/password-reset-token.model.js';
import { toPublicUser } from '../../../auth/public-user.js';
import type { IssuedTokens } from '../../../auth/session/cookies.js';
import { revokeAllSessions } from '../../../auth/session/sessions.js';
import { AccountChangedError, EmailTakenError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import { emailChangedEmail } from '../email-change-emails.js';
import { EmailChangeTokenModel } from '../email-change-token.model.js';
import { EmailChangeUndoTokenModel } from '../email-change-undo-token.model.js';
import { EMAIL_CHANGE_UNDO_TTL_DAYS } from '../email-change.constants.js';
import { InvalidEmailChangeTokenError } from '../email-change.errors.js';

export interface ConfirmChangeDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly sessions: SessionIssuer;
  /** The "this was not me" link into our own web app, with the token in the fragment. */
  readonly undoUrl: (token: string) => string;
}

/**
 * Redeems the link for the SIGNED-IN account it was issued to: the link is consumed atomically, the owner's way back
 * (the undo link) is made before the address moves, and the address and the session version move in one write. Every
 * session of the account ends, and a fresh one is returned for this browser.
 */
export const createConfirmChange =
  ({ audit, logger, mailer, sessions, undoUrl }: ConfirmChangeDependencies) =>
  async (
    userId: string,
    token: string,
    meta: RequestMeta,
  ): Promise<{ readonly user: PublicUser; readonly tokens: IssuedTokens }> => {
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
    // One moment for the undo row and the mail, so the time the mail shows is the one the link dies at.
    const undoExpiresAt = new Date(
      now.getTime() + EMAIL_CHANGE_UNDO_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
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
          expiresAt: undoExpiresAt,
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
              now,
              undoExpiresAt,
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
  };
