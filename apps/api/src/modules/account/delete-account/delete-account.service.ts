import type { Types } from 'mongoose';
import { loadEncryptionKey } from '../../../platform/crypto/secret-box.js';
import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import type { Env } from '../../../platform/env.js';
import { AppError, ConflictError, UnauthorizedError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { Mailer } from '../../../platform/mail/mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.service.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import { EmailChangeUndoTokenModel } from '../email-change/email-change-undo-token.model.js';
import type { RequestDeleteAccountInput } from '../account.schemas.js';
import { AccountChangedError } from '../../users/user.errors.js';
import { closeAccount } from './account-erasure.js';
import { accountDeletedEmail, deleteAccountEmail } from './delete-account-email.js';
import { DeleteAccountTokenModel } from './delete-account-token.model.js';

/** Short on purpose, like the reset link: a link that deletes an account is worth stealing. */
export const DELETE_ACCOUNT_TTL_MINUTES = 60;
/** Minimum gap between two deletion mails for the same account. */
export const DELETE_ACCOUNT_COOLDOWN_SECONDS = 60;

/**
 * One error for every kind of bad link - unknown, expired, already used, another account's, from
 * before the sessions ended or the address changed. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidDeleteAccountTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_DELETE_ACCOUNT_TOKEN');
  }
}

export class DeleteAccountCooldownError extends AppError {
  constructor() {
    super(
      'A link was sent a moment ago; please wait before asking again',
      429,
      'DELETE_ACCOUNT_COOLDOWN',
    );
  }
}

/** The mailer refused the email: nothing was kept, and the person can simply ask again. */
export class DeleteAccountNotSentError extends AppError {
  constructor() {
    super('The email could not be sent. Try again', 503, 'EMAIL_NOT_SENT');
  }
}

/** An admin is closed out of this on purpose: deleting the last one would leave nobody to run the site. */
export class AdminAccountNotDeletableError extends AppError {
  constructor() {
    super(
      'An admin account cannot be deleted. Ask the operator to remove the role first',
      403,
      'ADMIN_ACCOUNT_NOT_DELETABLE',
    );
  }
}

/**
 * The address was changed in the last 7 days, so the "this was not me" link in the old address's mail is
 * still live. Whoever holds a stolen session could delete the account and take that way back away from the
 * owner (the account would be gone before the link is used).
 */
export class EmailChangeUndoPendingError extends ConflictError {
  constructor() {
    super(
      'The email address was changed recently. Deleting the account opens when the time to undo that change has passed',
      'EMAIL_CHANGE_UNDO_PENDING',
    );
  }
}

/**
 * The account was claimed - it is closed to everyone, its sessions are over - but the erasure did not finish. The
 * operator finishes it (`admin:finish-deletions`); there is nothing the person can do, and trying again cannot work.
 */
export class DeletionInProgressError extends ConflictError {
  constructor() {
    super(
      'The account is closed and its deletion will be completed shortly. Nothing more is needed from you',
      'DELETION_IN_PROGRESS',
    );
  }
}

export interface DeleteAccountService {
  /**
   * Asks to delete the signed-in account. Nothing is deleted: a single-use link is emailed to the account's
   * own address (with two-factor on, the code is needed first). Returns the address it went to.
   */
  request(
    userId: string,
    input: RequestDeleteAccountInput,
    meta: RequestMeta,
  ): Promise<{ readonly sentTo: string }>;
  /**
   * Redeems the link for the SIGNED-IN account it was issued to, and deletes the account at that moment:
   * the sessions die first, then the bots and their keys, then everything the map says to erase, then the
   * account. Irreversible.
   */
  confirm(userId: string, token: string, meta: RequestMeta): Promise<void>;
}

export interface DeleteAccountDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: Mailer;
  readonly twoFactor: TwoFactorService;
}

export const createDeleteAccountService = ({
  env,
  logger,
  mailer,
  twoFactor,
}: DeleteAccountDependencies): DeleteAccountService => {
  const audit = createAuditService(logger);
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);

  /** Always our own web app - never a host taken from the request. */
  const confirmUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/account/delete?token=${encodeURIComponent(token)}`;

  /** The address can still be put back by its owner: see `EmailChangeUndoPendingError`. */
  const undoWindowOpen = async (userId: Types.ObjectId, now: Date): Promise<boolean> =>
    (await EmailChangeUndoTokenModel.exists({
      userId,
      usedAt: null,
      expiresAt: { $gt: now },
    })) !== null;

  return {
    async request(userId, input, meta) {
      const fail = (reason: string): void => {
        audit.record({
          action: 'account.delete_request',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
      };

      const user = await UserModel.findById(userId);
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      const now = new Date();
      // Refused before anything is counted or any code is spent.
      if (user.role === 'admin') {
        fail('admin');
        throw new AdminAccountNotDeletableError();
      }
      if (await undoWindowOpen(user._id, now)) {
        fail('email_change_undo_pending');
        throw new EmailChangeUndoPendingError();
      }
      // An account with two-factor on needs its code: asked for before anything is counted.
      if (user.twoFactorEnabled && input.twoFactorCode === undefined) {
        fail('two_factor_code_required');
        throw new TwoFactorCodeRequiredError();
      }

      // The cooldown is one atomic claim, made BEFORE the code is looked at: two requests at the same
      // moment cannot both pass it, and the one that loses it has spent no code. Anything that goes wrong
      // from here gives the claim back, so a refused code or a mail that did not leave does not lock the
      // person out for a minute.
      const claimed = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          status: 'active',
          sessionVersion: user.sessionVersion,
          $or: [
            { deleteAccountSentAt: null },
            {
              deleteAccountSentAt: {
                $lte: new Date(now.getTime() - DELETE_ACCOUNT_COOLDOWN_SECONDS * 1000),
              },
            },
          ],
        },
        { $set: { deleteAccountSentAt: now } },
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
        throw new DeleteAccountCooldownError();
      }
      // Undoes this request: the claim first (it is what would lock the person out), then the link it
      // made, by its own hash. Nothing here may hide the error that brought us here.
      const giveBack = async (tokenHash?: string): Promise<void> => {
        try {
          await UserModel.updateOne(
            { _id: user._id, deleteAccountSentAt: now },
            { $unset: { deleteAccountSentAt: 1 } },
          );
          if (tokenHash !== undefined) await DeleteAccountTokenModel.deleteOne({ tokenHash });
        } catch (error) {
          logger.error({ err: error, userId }, 'Failed to undo an account-deletion request');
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
        await DeleteAccountTokenModel.create({
          userId: user._id,
          tokenHash,
          email: user.email,
          sessionVersion: user.sessionVersion,
          expiresAt: new Date(now.getTime() + DELETE_ACCOUNT_TTL_MINUTES * 60 * 1000),
        });
      } catch (error) {
        await giveBack(tokenHash);
        throw error;
      }

      try {
        await mailer.send(
          deleteAccountEmail(user.email, confirmUrl(token), DELETE_ACCOUNT_TTL_MINUTES),
        );
      } catch (error) {
        // A link nobody received is worth nothing, and the person should be able to ask again at once.
        logger.error({ err: error, userId }, 'Failed to send the account-deletion link');
        await giveBack(tokenHash);
        fail('mail_failed');
        throw new DeleteAccountNotSentError();
      }

      // Only the newest link works: the stale ones in older emails die now - after the new one has left, so
      // a mail that fails costs the person nothing they already had.
      await DeleteAccountTokenModel.deleteMany({
        userId: user._id,
        tokenHash: { $ne: tokenHash },
      }).catch((error: unknown) => {
        logger.error({ err: error, userId }, 'Failed to remove the older account-deletion links');
      });

      audit.record({
        action: 'account.delete_request',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { sentTo: user.email };
    },

    async confirm(userId, token, meta) {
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
        await DeleteAccountTokenModel.updateOne(
          { _id: stored._id },
          { $unset: { usedAt: 1 } },
        ).catch((undoError: unknown) => {
          logger.error({ err: undoError, userId }, 'Failed to un-spend an account-deletion link');
        });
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
        await mailer.send(accountDeletedEmail(closing.email));
      } catch (error) {
        logger.error({ err: error, userId }, 'Failed to send the account-deleted notice');
      }
    },
  };
};
