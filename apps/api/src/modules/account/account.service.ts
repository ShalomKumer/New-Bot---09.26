import {
  AppError,
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import type { Mailer } from '../../platform/mail/mailer.js';
import { createAuditService } from '../audit/audit.service.js';
import { UserModel } from '../users/user.model.js';
import {
  AccountLockedError,
  toPublicUser,
  type PublicUser,
  type RequestMeta,
  type SessionIssuer,
} from '../auth/auth.service.js';
import type { IssuedTokens } from '../auth/cookies.js';
import { isLockedOut, recordFailedPassword } from '../auth/lockout.js';
import { passwordChangedEmail } from '../auth/password-changed-email.js';
import { PasswordResetTokenModel } from '../auth/password-reset/password-reset-token.model.js';
import { hashPassword, passwordContainsEmail, verifyPassword } from '../auth/password.js';
import { RefreshSessionModel } from '../auth/refresh-session.model.js';
import type { ChangePasswordInput } from './account.schemas.js';

/** A wrong current password. Not a 401: the caller IS signed in, and a 401 means "sign in again". */
export class IncorrectPasswordError extends AppError {
  constructor() {
    super('The current password is incorrect', 400, 'INCORRECT_PASSWORD');
  }
}

/** A Google-only account has no password to change (and none is added here - see docs/account.md). */
export class NoPasswordError extends ConflictError {
  constructor() {
    super('This account signs in with Google and has no password', 'NO_PASSWORD');
  }
}

/** The account changed while the request was being handled (a reset, another change). */
export class AccountChangedError extends ConflictError {
  constructor() {
    super('The account changed while this was being done. Try again', 'ACCOUNT_CHANGED');
  }
}

export interface AccountSummary {
  readonly user: PublicUser;
  /** How this account can sign in. Never the hash itself. */
  readonly signIn: { readonly password: boolean; readonly google: boolean };
}

export interface AccountService {
  get(userId: string): Promise<AccountSummary>;
  rename(userId: string, displayName: string, meta: RequestMeta): Promise<PublicUser>;
  /**
   * Checks the current password, sets the new one, and ends every session of the account - this
   * browser's too. It returns a FRESH session for this browser, so whoever changed the password
   * stays signed in here and nowhere else.
   */
  changePassword(
    userId: string,
    input: ChangePasswordInput,
    meta: RequestMeta,
  ): Promise<IssuedTokens>;
  /** Ends every session of the account and returns a fresh one for this browser. */
  endOtherSessions(userId: string, meta: RequestMeta): Promise<IssuedTokens>;
}

export interface AccountDependencies {
  readonly logger: Logger;
  readonly mailer: Mailer;
  readonly sessions: SessionIssuer;
}

export const createAccountService = ({
  logger,
  mailer,
  sessions,
}: AccountDependencies): AccountService => {
  const audit = createAuditService(logger);

  /** Every refresh session of the account ends; the new one is issued after this, never before. */
  const revokeAllSessions = async (userId: PublicUser['id']): Promise<void> => {
    await RefreshSessionModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    );
  };

  return {
    async get(userId) {
      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      return {
        user: toPublicUser(user),
        signIn: {
          password: typeof user.passwordHash === 'string',
          google: typeof user.googleId === 'string',
        },
      };
    },

    async rename(userId, displayName, meta) {
      const user = await UserModel.findOneAndUpdate(
        { _id: userId, status: 'active' },
        { $set: { displayName } },
        { returnDocument: 'after', runValidators: true },
      );
      if (user === null) throw new UnauthorizedError();

      audit.record({
        action: 'account.rename',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return toPublicUser(user);
    },

    async changePassword(userId, input, meta) {
      const fail = (reason: string, extra: Record<string, unknown> = {}): void => {
        audit.record({
          action: 'account.password_change',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason, ...extra },
        });
      };

      const user = await UserModel.findById(userId).select(
        '+passwordHash +failedLoginCount +lockedUntil',
      );
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      const oldHash = user.passwordHash;
      if (typeof oldHash !== 'string') {
        fail('no_password');
        throw new NoPasswordError();
      }

      // The same lock as the login page: a stolen session is no faster at guessing than a stranger.
      if (isLockedOut(user)) {
        fail('locked');
        throw new AccountLockedError();
      }

      if (!(await verifyPassword(oldHash, input.currentPassword))) {
        const { failedLoginCount, locked } = await recordFailedPassword(user._id);
        fail('wrong_password', { failedLoginCount, locked });
        throw new IncorrectPasswordError();
      }

      // The one rule the request schema cannot check by itself: it does not know the address.
      if (passwordContainsEmail(input.newPassword, user.email)) {
        throw new ValidationError([
          { path: 'newPassword', message: 'must not contain your email address' },
        ]);
      }
      const passwordHash = await hashPassword(input.newPassword);

      // One write: the password and the session version move together, and only if the account is
      // still the one that was checked above - the password hash is compared too, so a reset or a
      // second change that landed while this one was hashing is never overwritten.
      const updated = await UserModel.findOneAndUpdate(
        { _id: user._id, status: 'active', passwordHash: oldHash },
        {
          $set: { passwordHash, failedLoginCount: 0 },
          $unset: { lockedUntil: 1 },
          $inc: { sessionVersion: 1 },
        },
        { returnDocument: 'after' },
      );
      if (updated === null) {
        fail('changed_meanwhile');
        throw new AccountChangedError();
      }

      await revokeAllSessions(userId);
      // A reset link asked for earlier must not outlive the password it was meant to replace.
      await PasswordResetTokenModel.deleteMany({ userId: user._id });
      const tokens = await sessions.issueSession(updated, meta);

      audit.record({
        action: 'account.password_change',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      // The password is already changed: a mail outage - or a mailer that hangs, or one that throws
      // before it even returns a promise - must neither hold the answer nor turn it into a failure.
      void Promise.resolve()
        .then(() =>
          mailer.send(passwordChangedEmail({ email: user.email, displayName: user.displayName })),
        )
        .catch((error: unknown) => {
          logger.error({ err: error, userId }, 'Failed to send the password-changed email');
        });

      return tokens;
    },

    async endOtherSessions(userId, meta) {
      const updated = await UserModel.findOneAndUpdate(
        { _id: userId, status: 'active' },
        { $inc: { sessionVersion: 1 } },
        { returnDocument: 'after' },
      );
      if (updated === null) throw new UnauthorizedError();

      await revokeAllSessions(userId);
      const tokens = await sessions.issueSession(updated, meta);

      audit.record({
        action: 'account.sign_out_others',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return tokens;
    },
  };
};
