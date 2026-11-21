import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';
import type { Env } from '../../../platform/env.js';
import { AppError, UnauthorizedError } from '../../../platform/http/errors.js';
import type { Logger } from '../../../platform/logger.js';
import type { LetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createAuditService } from '../../audit/audit.service.js';
import type { RequestMeta } from '../../auth/auth.service.js';
import {
  auditingRefusal,
  TwoFactorCodeRequiredError,
  type TwoFactorService,
} from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import type { RequestDataExportInput } from '../account.schemas.js';
import { AccountChangedError } from '../../users/user.errors.js';
import { dataExportEmail } from './data-export-email.js';
import { DataExportTokenModel } from './data-export-token.model.js';
import { buildPersonalDataExport, type PersonalDataExport } from './personal-data-export.js';

/** Short on purpose, like the reset link: a link that hands out the account's data is worth stealing. */
export const DATA_EXPORT_TTL_MINUTES = 60;
/** Minimum gap between two data-export mails for the same account. */
export const DATA_EXPORT_COOLDOWN_SECONDS = 60;

/**
 * One error for every kind of bad link - unknown, expired, already used, another account's, from
 * before the sessions ended or the address changed. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidDataExportTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_DATA_EXPORT_TOKEN');
  }
}

export class DataExportCooldownError extends AppError {
  constructor() {
    super(
      'A link was sent a moment ago; please wait before asking again',
      429,
      'DATA_EXPORT_COOLDOWN',
    );
  }
}

/** The mailer refused the email: nothing was kept, and the person can simply ask again. */
export class DataExportNotSentError extends AppError {
  constructor() {
    super('The email could not be sent. Try again', 503, 'EMAIL_NOT_SENT');
  }
}

export interface DataExportService {
  /**
   * Asks for a copy of the signed-in account's data. Nothing is built yet: a single-use link is
   * emailed to the account's own address (with two-factor on, the code is needed first). Returns the
   * address it went to.
   */
  request(
    userId: string,
    input: RequestDataExportInput,
    meta: RequestMeta,
  ): Promise<{ readonly sentTo: string }>;
  /**
   * Redeems the link for the SIGNED-IN account it was issued to, and builds the copy at that moment.
   * Nothing is stored: a second download needs a second link.
   */
  download(userId: string, token: string, meta: RequestMeta): Promise<PersonalDataExport>;
}

export interface DataExportDependencies {
  readonly env: Env;
  readonly logger: Logger;
  readonly mailer: LetterMailer;
  readonly twoFactor: TwoFactorService;
}

/** Builds the service behind a person's copy of their data: an emailed single-use link, and the file made only when the button is pressed. */
export const createDataExportService = ({
  env,
  logger,
  mailer,
  twoFactor,
}: DataExportDependencies): DataExportService => {
  const audit = createAuditService(logger);

  /** Always our own web app - never a host taken from the request. */
  const downloadUrl = (token: string): string =>
    `${env.WEB_APP_URL.replace(/\/+$/, '')}/account/export?token=${encodeURIComponent(token)}`;

  return {
    async request(userId, input, meta) {
      const fail = (reason: string): void => {
        audit.record({
          action: 'account.data_export_request',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
      };

      const user = await UserModel.findById(userId);
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      // An account with two-factor on needs its code: asked for before anything is counted.
      if (user.twoFactorEnabled && input.twoFactorCode === undefined) {
        fail('two_factor_code_required');
        throw new TwoFactorCodeRequiredError();
      }

      // The cooldown is one atomic claim, made BEFORE the code is looked at: two requests at the same
      // moment cannot both pass it, and the one that loses it has spent no code. Anything that goes wrong
      // from here gives the claim back, so a refused code or a mail that did not leave does not lock the
      // person out for a minute.
      const now = new Date();
      const claimed = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          status: 'active',
          sessionVersion: user.sessionVersion,
          $or: [
            { dataExportSentAt: null },
            {
              dataExportSentAt: {
                $lte: new Date(now.getTime() - DATA_EXPORT_COOLDOWN_SECONDS * 1000),
              },
            },
          ],
        },
        { $set: { dataExportSentAt: now } },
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
        throw new DataExportCooldownError();
      }
      // Undoes this request: the claim first (it is what would lock the person out), then the link it
      // made, by its own hash. Nothing here may hide the error that brought us here.
      const giveBack = async (tokenHash?: string): Promise<void> => {
        try {
          await UserModel.updateOne(
            { _id: user._id, dataExportSentAt: now },
            { $unset: { dataExportSentAt: 1 } },
          );
          if (tokenHash !== undefined) await DataExportTokenModel.deleteOne({ tokenHash });
        } catch (error) {
          logger.error({ err: error, userId }, 'Failed to undo a data-export request');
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
      const expiresAt = new Date(now.getTime() + DATA_EXPORT_TTL_MINUTES * 60 * 1000);
      try {
        await DataExportTokenModel.create({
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
          dataExportEmail(user.email, downloadUrl(token), DATA_EXPORT_TTL_MINUTES, expiresAt),
        );
      } catch (error) {
        // A link nobody received is worth nothing, and the person should be able to ask again at once.
        logger.error({ err: error, userId }, 'Failed to send the data-export link');
        await giveBack(tokenHash);
        fail('mail_failed');
        throw new DataExportNotSentError();
      }

      // Only the newest link works: the stale ones in older emails die now - after the new one has left, so
      // a mail that fails costs the person nothing they already had. (Until this ran they were all the
      // owner's links, good once each; failing to remove them is logged, not fatal.)
      await DataExportTokenModel.deleteMany({
        userId: user._id,
        tokenHash: { $ne: tokenHash },
      }).catch((error: unknown) => {
        logger.error({ err: error, userId }, 'Failed to remove the older data-export links');
      });

      audit.record({
        action: 'account.data_export_request',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { sentTo: user.email };
    },

    async download(userId, token, meta) {
      const fail = (reason: string): never => {
        audit.record({
          action: 'account.data_export',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new InvalidDataExportTokenError();
      };

      const user = await UserModel.findById(userId);
      if (user === null || user.status !== 'active') throw new UnauthorizedError();

      const now = new Date();
      const stored = await DataExportTokenModel.findOne({ tokenHash: sha256Hex(token) });
      if (stored === null) return fail('unknown');
      if (!stored.userId.equals(user._id)) return fail('wrong_user');
      if (stored.usedAt instanceof Date) return fail('used');
      if (stored.expiresAt.getTime() <= now.getTime()) return fail('expired');
      if (stored.email !== user.email) return fail('email_changed');
      if (stored.sessionVersion !== user.sessionVersion) return fail('sessions_ended');

      // Atomic: two concurrent redemptions of one link cannot both get the file.
      const consumed = await DataExportTokenModel.findOneAndUpdate(
        { _id: stored._id, usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      if (consumed === null) return fail('used');

      let file: PersonalDataExport;
      try {
        file = await buildPersonalDataExport(user._id, now);
      } catch (error) {
        // Nothing was handed out, and the person is told to try again - so the link must not stay spent.
        await DataExportTokenModel.updateOne({ _id: stored._id }, { $unset: { usedAt: 1 } }).catch(
          (undoError: unknown) => {
            logger.error({ err: undoError, userId }, 'Failed to un-spend a data-export link');
          },
        );
        throw error;
      }

      audit.record({
        action: 'account.data_export',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return file;
    },
  };
};
