import { AppError, ConflictError, UnauthorizedError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import type { Mailer } from '../../platform/mail/mailer.js';
import { createAuditService } from '../audit/audit.service.js';
import { UserModel } from '../users/user.model.js';
import {
  toPublicUser,
  type PublicUser,
  type RequestMeta,
  type SessionIssuer,
} from '../auth/auth.service.js';
import type { IssuedTokens } from '../auth/cookies.js';
import { revokeAllSessions } from '../auth/sessions.js';
import { generateTotpSecret, otpauthUrl } from '../auth/two-factor/totp.js';
import {
  twoFactorChangedEmail,
  type TwoFactorChange,
} from '../auth/two-factor/two-factor-changed-email.js';
import { refusalReason, type TwoFactorService } from '../auth/two-factor/two-factor.service.js';
import { AccountChangedError } from './account.service.js';
import { proveCurrentPassword } from './current-password.js';
import type {
  DisableTwoFactorInput,
  EnableTwoFactorInput,
  StartTwoFactorSetupInput,
} from './account.schemas.js';

/** Shown in the authenticator app next to the account's address. */
export const TWO_FACTOR_ISSUER = 'Automatic Trading';
/** How long a secret that is being set up waits for its first code. */
export const SETUP_TTL_MINUTES = 15;

/** For now two-factor is for admins only (`docs/two-factor.md`): there are no backup codes yet. */
export class TwoFactorForAdminsOnlyError extends AppError {
  constructor() {
    super(
      'Two-factor authentication is available to admin accounts only',
      403,
      'TWO_FACTOR_ADMINS_ONLY',
    );
  }
}

export class TwoFactorAlreadyOnError extends ConflictError {
  constructor() {
    super('Two-factor authentication is already on', 'TWO_FACTOR_ALREADY_ON');
  }
}

export class TwoFactorNotOnError extends ConflictError {
  constructor() {
    super('Two-factor authentication is not on', 'TWO_FACTOR_NOT_ON');
  }
}

/** The secret that was shown was never confirmed in time (or was replaced): start the setup again. */
export class TwoFactorSetupExpiredError extends ConflictError {
  constructor() {
    super('This setup has expired. Start it again', 'TWO_FACTOR_SETUP_EXPIRED');
  }
}

export interface TwoFactorSetup {
  /** The shared secret as the base32 text an authenticator app takes. Shown once, here. */
  readonly secret: string;
  /** The same, as the `otpauth://` link a QR code carries. */
  readonly otpauthUrl: string;
}

export interface TwoFactorSettingsResult {
  readonly user: PublicUser;
  readonly tokens: IssuedTokens;
}

export interface TwoFactorSettingsService {
  /**
   * Starts turning two-factor on: needs the current password (a stolen session must not be able to
   * plant its own authenticator), makes a secret and keeps it PENDING. Nothing is on until `enable`.
   */
  setup(
    userId: string,
    input: StartTwoFactorSetupInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSetup>;
  /**
   * Turns it on, with the first code from the app. Ends every session of the account and returns a
   * fresh one for this browser - so a session that was open before cannot outlive the second factor.
   */
  enable(
    userId: string,
    input: EnableTwoFactorInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSettingsResult>;
  /** Turns it off: the password AND a code, then the same end of every other session. */
  disable(
    userId: string,
    input: DisableTwoFactorInput,
    meta: RequestMeta,
  ): Promise<TwoFactorSettingsResult>;
}

export interface TwoFactorSettingsDependencies {
  readonly logger: Logger;
  readonly mailer: Mailer;
  readonly sessions: SessionIssuer;
  readonly twoFactor: TwoFactorService;
}

export const createTwoFactorSettingsService = ({
  logger,
  mailer,
  sessions,
  twoFactor,
}: TwoFactorSettingsDependencies): TwoFactorSettingsService => {
  const audit = createAuditService(logger);

  const recorder =
    (action: string, userId: string, meta: RequestMeta) =>
    (reason: string, extra: Record<string, unknown> = {}): void => {
      audit.record({
        action,
        outcome: 'failure',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { reason, ...extra },
      });
    };

  /** The owner hears of it. A mail outage must neither hold the answer nor turn it into a failure. */
  const tellTheOwner = (
    user: { email: string; displayName: string },
    userId: string,
    change: TwoFactorChange,
  ): void => {
    void Promise.resolve()
      .then(() => mailer.send(twoFactorChangedEmail(user, change)))
      .catch((error: unknown) => {
        logger.error({ err: error, userId }, 'Failed to send the two-factor email');
      });
  };

  return {
    async setup(userId, input, meta) {
      const fail = recorder('account.two_factor_setup', userId, meta);

      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      if (user.role !== 'admin') {
        fail('not_admin');
        throw new TwoFactorForAdminsOnlyError();
      }
      if (user.twoFactorEnabled) {
        fail('already_on');
        throw new TwoFactorAlreadyOnError();
      }
      await proveCurrentPassword(user, input.currentPassword, fail);

      const secret = generateTotpSecret();
      const written = await UserModel.updateOne(
        // `$ne: true`, not `false`: an account written before the flag existed has no such field, and
        // the default is only applied when it is read.
        { _id: user._id, status: 'active', twoFactorEnabled: { $ne: true } },
        {
          $set: {
            twoFactorPendingSecret: twoFactor.seal(user._id, secret),
            twoFactorPendingUntil: new Date(Date.now() + SETUP_TTL_MINUTES * 60 * 1000),
          },
        },
      );
      if (written.matchedCount === 0) {
        fail('changed_meanwhile');
        throw new AccountChangedError();
      }

      audit.record({
        action: 'account.two_factor_setup',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      // Anyone with the password can get this far, and until the owner enrols the account is first come,
      // first served: the owner hears the moment a setup starts, not only when it is finished.
      tellTheOwner(user, userId, 'setup');
      return {
        secret,
        otpauthUrl: otpauthUrl({
          secretBase32: secret,
          account: user.email,
          issuer: TWO_FACTOR_ISSUER,
        }),
      };
    },

    async enable(userId, input, meta) {
      const fail = recorder('account.two_factor_enable', userId, meta);

      const user = await UserModel.findById(userId).select(
        '+twoFactorPendingSecret +twoFactorPendingUntil',
      );
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      // The setup was started by an admin; an account demoted since does not finish it.
      if (user.role !== 'admin') {
        fail('not_admin');
        throw new TwoFactorForAdminsOnlyError();
      }
      if (user.twoFactorEnabled) {
        fail('already_on');
        throw new TwoFactorAlreadyOnError();
      }
      const pending = user.twoFactorPendingSecret;
      const until = user.twoFactorPendingUntil;
      if (!pending || !(until instanceof Date) || until.getTime() <= Date.now()) {
        fail('no_pending_setup');
        throw new TwoFactorSetupExpiredError();
      }

      let step: number;
      try {
        step = await twoFactor.checkSetupCode(
          user._id,
          twoFactor.open(user._id, pending),
          input.code,
        );
      } catch (error) {
        const reason = refusalReason(error);
        if (reason !== null) fail(reason);
        throw error;
      }

      // One write turns it on: the secret that was confirmed (and only if it is still the pending
      // one), the step the code spent, the end of every session through the version.
      const updated = await UserModel.findOneAndUpdate(
        {
          _id: user._id,
          status: 'active',
          twoFactorEnabled: { $ne: true },
          'twoFactorPendingSecret.iv': pending.iv,
          'twoFactorPendingSecret.tag': pending.tag,
        },
        {
          $set: {
            twoFactorEnabled: true,
            twoFactorSecret: {
              v: pending.v,
              iv: pending.iv,
              ciphertext: pending.ciphertext,
              tag: pending.tag,
            },
            twoFactorLastStep: step,
            twoFactorFailedCount: 0,
          },
          $unset: { twoFactorPendingSecret: 1, twoFactorPendingUntil: 1, twoFactorLockedUntil: 1 },
          $inc: { sessionVersion: 1 },
        },
        { returnDocument: 'after' },
      );
      if (updated === null) {
        fail('changed_meanwhile');
        throw new AccountChangedError();
      }

      audit.record({
        action: 'account.two_factor_enable',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      tellTheOwner(user, userId, 'enabled');
      await revokeAllSessions(userId);
      const tokens = await sessions.issueSession(updated, meta);
      return { user: toPublicUser(updated), tokens };
    },

    async disable(userId, input, meta) {
      const fail = recorder('account.two_factor_disable', userId, meta);

      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      if (!user.twoFactorEnabled) {
        fail('not_on');
        throw new TwoFactorNotOnError();
      }
      // Both factors, as for anything that matters: the password first, then the code.
      await proveCurrentPassword(user, input.currentPassword, fail);
      try {
        await twoFactor.verifyCode(user._id, input.code);
      } catch (error) {
        const reason = refusalReason(error);
        if (reason !== null) fail(reason);
        throw error;
      }

      const updated = await UserModel.findOneAndUpdate(
        { _id: user._id, status: 'active', twoFactorEnabled: true },
        {
          $set: { twoFactorEnabled: false, twoFactorFailedCount: 0 },
          $unset: {
            twoFactorSecret: 1,
            twoFactorPendingSecret: 1,
            twoFactorPendingUntil: 1,
            twoFactorLastStep: 1,
            twoFactorLockedUntil: 1,
          },
          $inc: { sessionVersion: 1 },
        },
        { returnDocument: 'after' },
      );
      if (updated === null) {
        fail('changed_meanwhile');
        throw new AccountChangedError();
      }

      audit.record({
        action: 'account.two_factor_disable',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      tellTheOwner(user, userId, 'disabled');
      await revokeAllSessions(userId);
      const tokens = await sessions.issueSession(updated, meta);
      return { user: toPublicUser(updated), tokens };
    },
  };
};
