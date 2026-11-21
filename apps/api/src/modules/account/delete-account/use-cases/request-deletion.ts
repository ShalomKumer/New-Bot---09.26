import { randomUrlSafeToken, sha256Hex } from '../../../../platform/crypto/random-token.js';
import { UnauthorizedError } from '../../../../platform/http/errors.js';
import type { Logger } from '../../../../platform/logger.js';
import type { LetterMailer } from '../../../../platform/mail/letter/letter-mailer.js';
import type { AuditService } from '../../../audit/audit.service.js';
import type { RequestMeta } from '../../../auth/auth.types.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../../auth/two-factor/two-factor.service.js';
import { AccountChangedError } from '../../../users/user.errors.js';
import { UserModel } from '../../../users/user.model.js';
import type { RequestDeleteAccountInput } from '../../account.schemas.js';
import { deleteAccountEmail } from '../delete-account-email.js';
import { DeleteAccountTokenModel } from '../delete-account-token.model.js';
import {
  DELETE_ACCOUNT_COOLDOWN_SECONDS,
  DELETE_ACCOUNT_TTL_MINUTES,
} from '../delete-account.constants.js';
import {
  AdminAccountNotDeletableError,
  DeleteAccountCooldownError,
  DeleteAccountNotSentError,
  EmailChangeUndoPendingError,
} from '../delete-account.errors.js';
import { undoWindowOpen } from '../delete-account.helpers.js';

export interface RequestDeletionDependencies {
  readonly audit: AuditService;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly twoFactor: TwoFactorService;
  /** The link into our own web app that confirms the deletion; the host is never taken from the request. */
  readonly confirmUrl: (token: string) => string;
}

/**
 * Asks to delete the signed-in account. Nothing is deleted: an admin and an address change that can still be undone
 * are refused first; the cooldown is one atomic claim made before the code is looked at (given back if anything
 * fails); and a single-use link goes to the account's own address.
 */
export const createRequestDeletion =
  ({ audit, logger, mailer, twoFactor, confirmUrl }: RequestDeletionDependencies) =>
  async (
    userId: string,
    input: RequestDeleteAccountInput,
    meta: RequestMeta,
  ): Promise<{ readonly sentTo: string }> => {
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
    // One moment for the row and the mail, so the time the mail shows is the one the link dies at.
    const expiresAt = new Date(now.getTime() + DELETE_ACCOUNT_TTL_MINUTES * 60 * 1000);
    try {
      await DeleteAccountTokenModel.create({
        userId: user._id,
        tokenHash,
        email: user.email,
        sessionVersion: user.sessionVersion,
        expiresAt,
      });
    } catch (error) {
      await giveBack(tokenHash);
      throw error;
    }

    try {
      await mailer.send(
        deleteAccountEmail(user.email, confirmUrl(token), DELETE_ACCOUNT_TTL_MINUTES, expiresAt),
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
  };
