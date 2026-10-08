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
import { claimPasswordAttempt, clearFailedPasswords } from '../auth/lockout.js';
import { passwordChangedEmail } from '../auth/password-changed-email.js';
import { PasswordResetTokenModel } from '../auth/password-reset/password-reset-token.model.js';
import { hashPassword, passwordContainsEmail, verifyPassword } from '../auth/password.js';
import { RefreshSessionModel } from '../auth/refresh-session.model.js';
import { revokeAllSessions } from '../auth/sessions.js';
import { hashRefreshToken } from '../auth/tokens.js';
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
  /**
   * Ends every session of the account and returns a fresh one for this browser. The caller must
   * also present a live refresh token of THIS account: an access cookie on its own is only worth
   * 15 minutes, and this would turn it into a 30-day session.
   */
  endOtherSessions(
    userId: string,
    refreshToken: string | undefined,
    meta: RequestMeta,
  ): Promise<IssuedTokens>;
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

      const user = await UserModel.findById(userId).select('+passwordHash');
      if (user === null || user.status !== 'active') throw new UnauthorizedError();
      const oldHash = user.passwordHash;
      if (typeof oldHash !== 'string') {
        fail('no_password');
        throw new NoPasswordError();
      }

      // The same lock as the login page: a stolen session is no faster at guessing than a stranger.
      // The attempt is claimed BEFORE the password is looked at (see `claimPasswordAttempt`), so
      // guesses sent at the same moment cannot all be checked; a locked account is refused by the
      // claim itself.
      const attempt = await claimPasswordAttempt(user._id);
      if (attempt === null) {
        fail('locked');
        throw new AccountLockedError();
      }

      if (!(await verifyPassword(oldHash, input.currentPassword))) {
        fail('wrong_password', {
          failedLoginCount: attempt.failedLoginCount,
          locked: attempt.locked,
        });
        throw new IncorrectPasswordError();
      }
      // Right: the guesses before it are forgiven, and the lock this very attempt may have set is
      // lifted - whatever happens to the new password below is not a guess at the old one.
      await clearFailedPasswords(user._id);

      // The one rule the request schema cannot check by itself: it does not know the address.
      if (passwordContainsEmail(input.newPassword, user.email)) {
        fail('contains_email');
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

      // The password has changed, so the record and the owner's email come first: if one of the
      // steps below fails, the change is still on the record and the owner still hears of it. A mail
      // outage - or a mailer that hangs, or one that throws before it even returns a promise - must
      // neither hold the answer nor turn it into a failure.
      audit.record({
        action: 'account.password_change',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      void Promise.resolve()
        .then(() =>
          mailer.send(passwordChangedEmail({ email: user.email, displayName: user.displayName })),
        )
        .catch((error: unknown) => {
          logger.error({ err: error, userId }, 'Failed to send the password-changed email');
        });

      await revokeAllSessions(userId);
      // A reset link asked for earlier must not outlive the password it was meant to replace.
      await PasswordResetTokenModel.deleteMany({ userId: user._id });
      return sessions.issueSession(updated, meta);
    },

    async endOtherSessions(userId, refreshToken, meta) {
      const refuse = (reason: string): never => {
        audit.record({
          action: 'account.sign_out_others',
          outcome: 'failure',
          actorUserId: userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new UnauthorizedError();
      };

      // The access cookie got the caller this far, but on its own it is a 15-minute pass. This
      // action mints a 30-day session, so it needs proof of a whole sign-in: a live refresh token
      // that belongs to this very account (the cookie is only sent to `/api/auth`, which is where
      // the route lives).
      if (refreshToken === undefined || refreshToken.length === 0)
        return refuse('no_refresh_token');
      const session = await RefreshSessionModel.findOne({
        tokenHash: hashRefreshToken(refreshToken),
        userId,
      });
      if (
        session === null ||
        session.revokedAt ||
        session.replacedByHash ||
        session.expiresAt <= new Date()
      ) {
        return refuse('refresh_token_not_live');
      }

      // The version is compared too: a change or another sign-out that landed meanwhile wins.
      const updated = await UserModel.findOneAndUpdate(
        { _id: userId, status: 'active', sessionVersion: session.sessionVersion },
        { $inc: { sessionVersion: 1 } },
        { returnDocument: 'after' },
      );
      if (updated === null) return refuse('changed_meanwhile');

      audit.record({
        action: 'account.sign_out_others',
        actorUserId: userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      await revokeAllSessions(userId);
      return sessions.issueSession(updated, meta);
    },
  };
};
