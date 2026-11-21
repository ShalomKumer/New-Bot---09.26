import { sha256Hex } from '../../../../platform/crypto/random-token.js';
import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { Logger } from '../../../../platform/logger.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import type { RequestMeta } from '../../../auth/auth.types.js';
import { UserModel } from '../../../users/user.model.js';
import { closeAccount } from '../account-erasure.js';
import { accountDeletedEmail } from '../delete-account-email.js';
import { DeleteAccountTokenModel } from '../delete-account-token.model.js';
import {
  AdminAccountNotDeletableError,
  DeletionInProgressError,
  EmailChangeUndoPendingError,
  InvalidDeleteAccountTokenError,
} from '../delete-account.errors.js';
import { undoWindowOpen } from '../delete-account.helpers.js';

export interface ConfirmDeletionDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  /** The key the closed-account fingerprint of the address is made with (`account-erasure.ts`). */
  readonly encryptionKey: Buffer;
}

/**
 * Redeems the link for the SIGNED-IN account it was issued to, and deletes the account at that moment. The link is
 * consumed atomically; the account is claimed as `closing` in one write (the point of no return, which also moves the
 * session version); then the data is erased and the person is told. Irreversible.
 */
export const createConfirmDeletion =
  ({ audit, logger, mailer, encryptionKey }: ConfirmDeletionDependencies) =>
  async (userId: string, token: string, meta: RequestMeta): Promise<void> => {
    const fail = (reason: string): never => {
      audit.record({
        action: 'account.delete',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason },
      });
      throw new InvalidDeleteAccountTokenError();
    };

    const user = await UserModel.findById(userId);
    if (user === null || user.status !== 'active') throw new UnauthorizedError();

    const now = new Date();
    const stored = await DeleteAccountTokenModel.findOne({ tokenHash: sha256Hex(token) });
    if (stored === null) return fail('unknown');
    if (!stored.userId.equals(user._id)) return fail('wrong_user');
    if (stored.usedAt instanceof Date) return fail('used');
    if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired');
    if (stored.email !== user.email) return fail('email_changed');
    if (stored.sessionVersion !== user.sessionVersion) return fail('sessions_ended');

    // What made the account undeletable since the link was asked for. Checked before the link is spent,
    // so it is still good once the reason goes away.
    if (user.role === 'admin') {
      audit.record({
        action: 'account.delete',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'admin' },
      });
      throw new AdminAccountNotDeletableError();
    }
    if (await undoWindowOpen(user._id, now)) {
      audit.record({
        action: 'account.delete',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'email_change_undo_pending' },
      });
      throw new EmailChangeUndoPendingError();
    }

    // Atomic: two concurrent redemptions of one link cannot both go on.
    const consumed = await DeleteAccountTokenModel.findOneAndUpdate(
      { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
      { $set: { usedAt: now } },
    );
    if (consumed === null) return fail('used');

    // The point of no return, and one atomic write: the account is claimed as `closing` and its
    // `sessionVersion` moves, so every access token dies on its next request and nobody can sign in again
    // (a refresh, a password, Google and a reset all refuse an account that is not `active`). It holds only
    // if the account is still exactly what the link was issued for.
    let closing;
    try {
      closing = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          status: 'active',
          role: 'user',
          email: stored.email,
          sessionVersion: stored.sessionVersion,
        },
        { $set: { status: 'closing' }, $inc: { sessionVersion: 1 } },
      );
    } catch (error) {
      // Nothing was claimed, so the link must not stay spent: the person asks for nothing again. (If the write
      // did go through and only its answer was lost, the account is `closing` and this link opens nothing.)
      await DeleteAccountTokenModel.updateOne({ _id: stored._id }, { $unset: { usedAt: 1 } }).catch(
        (undoError: unknown) => {
          logger.error({ err: undoError, userId }, 'Failed to un-spend an account-deletion link');
        },
      );
      throw error;
    }
    if (closing === null) return fail('changed_meanwhile');

    try {
      await closeAccount({ userId: user._id, email: closing.email, encryptionKey, now });
    } catch (error) {
      // The account is closed to everyone but not yet erased. Running `admin:finish-deletions` finishes
      // it; nothing here is lost by running it twice.
      logger.error(
        { err: error, userId },
        'Account deletion was cut off - run admin:finish-deletions',
      );
      audit.record({
        action: 'account.delete',
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason: 'erase_failed' },
      });
      throw new DeletionInProgressError();
    }

    audit.record({
      action: 'account.delete',
      actorUserId: userId,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    // Last, and not part of the deletion: the account is gone whether or not this mail leaves.
    try {
      await mailer.send(accountDeletedEmail(closing.email, new Date()));
    } catch (error) {
      logger.error({ err: error, userId }, 'Failed to send the account-deleted notice');
    }
  };
