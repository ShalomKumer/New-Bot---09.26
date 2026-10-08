import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import type { UserRole, UserStatus } from '@app/shared';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { AppError, ConflictError, UnauthorizedError } from '../../platform/http/errors.js';
import { createAuditService } from '../audit/audit.service.js';
import { UserModel } from '../users/user.model.js';
import type { IssuedTokens } from './cookies.js';
import { getDummyHash, hashPassword, verifyPassword } from './password.js';
import { RefreshSessionModel } from './refresh-session.model.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import {
  createAccessTokenSigner,
  generateRefreshToken,
  hashRefreshToken,
  REFRESH_TOKEN_TTL_SECONDS,
} from './tokens.js';

/** Lock the account after this many consecutive failures... */
export const MAX_FAILED_LOGINS = 5;
/** ...for this long. Long enough to kill online guessing, short enough not to punish a typo. */
export const LOCKOUT_MINUTES = 15;

export class InvalidCredentialsError extends AppError {
  constructor() {
    // One message for "no such user" and "wrong password", so the response
    // never confirms whether an email is registered.
    super('Email or password is incorrect', 401, 'INVALID_CREDENTIALS');
  }
}

export class AccountLockedError extends AppError {
  constructor() {
    super('Too many failed attempts. Try again later', 429, 'ACCOUNT_LOCKED');
  }
}

export class AccountSuspendedError extends AppError {
  constructor() {
    super('This account is suspended', 403, 'ACCOUNT_SUSPENDED');
  }
}

export class RefreshTokenReusedError extends AppError {
  constructor() {
    super('Session is no longer valid', 401, 'REFRESH_TOKEN_REUSED');
  }
}

/** The only shape of a user that ever leaves the server. An allowlist, not a denylist. */
export interface PublicUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
  readonly createdAt: Date;
}

export interface RequestMeta {
  readonly ip: string | undefined;
  readonly userAgent: string | undefined;
}

export interface AuthResult {
  readonly user: PublicUser;
  readonly tokens: IssuedTokens;
}

/** Anything that can start a session for an already-authenticated user (e.g. Google sign-in). */
export interface SessionIssuer {
  /** Starts a brand-new session family. The caller has ALREADY verified who this is. */
  issueSession(user: UserLike, meta: RequestMeta): Promise<IssuedTokens>;
}

export interface AuthService extends SessionIssuer {
  register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult>;
  login(input: LoginInput, meta: RequestMeta): Promise<AuthResult>;
  refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens>;
  logout(refreshToken: string | undefined, meta: RequestMeta): Promise<void>;
}

export interface UserLike {
  _id: Types.ObjectId;
  email: string;
  displayName: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  sessionVersion: number;
  createdAt?: Date;
}

export const toPublicUser = (user: UserLike): PublicUser => ({
  id: user._id.toString(),
  email: user.email,
  displayName: user.displayName,
  role: user.role,
  status: user.status,
  emailVerified: user.emailVerified,
  twoFactorEnabled: user.twoFactorEnabled,
  createdAt: user.createdAt ?? new Date(0),
});

export const createAuthService = ({ env, logger }: { env: Env; logger: Logger }): AuthService => {
  const signer = createAccessTokenSigner(env.JWT_SECRET);
  const audit = createAuditService(logger);

  /** Mint an access token and persist a new refresh session in the given family. */
  const issueTokens = async (
    user: UserLike,
    familyId: string,
    meta: RequestMeta,
  ): Promise<IssuedTokens> => {
    const refreshToken = generateRefreshToken();

    await RefreshSessionModel.create({
      userId: user._id,
      tokenHash: hashRefreshToken(refreshToken),
      familyId,
      sessionVersion: user.sessionVersion,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      ...(meta.ip !== undefined ? { ip: meta.ip } : {}),
      ...(meta.userAgent !== undefined ? { userAgent: meta.userAgent } : {}),
    });

    const accessToken = await signer.sign({
      sub: user._id.toString(),
      role: user.role,
      sv: user.sessionVersion,
    });
    return { accessToken, refreshToken };
  };

  return {
    issueSession: (user, meta) => issueTokens(user, randomUUID(), meta),

    async register(input, meta) {
      const existing = await UserModel.exists({ email: input.email });
      if (existing !== null) {
        audit.record({
          action: 'auth.register',
          outcome: 'failure',
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'email_taken' },
        });
        throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
      }

      const user = await UserModel.create({
        email: input.email,
        displayName: input.displayName,
        passwordHash: await hashPassword(input.password),
      });

      audit.record({
        action: 'auth.register',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const tokens = await issueTokens(user, randomUUID(), meta);
      return { user: toPublicUser(user), tokens };
    },

    async login(input, meta) {
      const user = await UserModel.findOne({ email: input.email }).select(
        '+passwordHash +failedLoginCount +lockedUntil',
      );

      if (user === null || typeof user.passwordHash !== 'string') {
        // Burn the same time a real password check would, then fail identically.
        await verifyPassword(await getDummyHash(), input.password);
        audit.record({
          action: 'auth.login',
          outcome: 'failure',
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'unknown_email_or_no_password' },
        });
        throw new InvalidCredentialsError();
      }

      if (
        user.lockedUntil !== undefined &&
        user.lockedUntil !== null &&
        user.lockedUntil > new Date()
      ) {
        audit.record({
          action: 'auth.login',
          outcome: 'failure',
          actorUserId: user._id,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'locked' },
        });
        throw new AccountLockedError();
      }

      const passwordOk = await verifyPassword(user.passwordHash, input.password);
      if (!passwordOk) {
        const failedLoginCount = user.failedLoginCount + 1;
        const lock = failedLoginCount >= MAX_FAILED_LOGINS;
        await UserModel.updateOne(
          { _id: user._id },
          lock
            ? {
                $set: {
                  failedLoginCount,
                  lockedUntil: new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000),
                },
              }
            : { $set: { failedLoginCount } },
        );
        audit.record({
          action: 'auth.login',
          outcome: 'failure',
          actorUserId: user._id,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'wrong_password', failedLoginCount, locked: lock },
        });
        throw new InvalidCredentialsError();
      }

      if (user.status !== 'active') {
        audit.record({
          action: 'auth.login',
          outcome: 'failure',
          actorUserId: user._id,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason: 'suspended' },
        });
        throw new AccountSuspendedError();
      }

      await UserModel.updateOne(
        { _id: user._id },
        { $set: { failedLoginCount: 0, lastLoginAt: new Date() }, $unset: { lockedUntil: 1 } },
      );

      audit.record({
        action: 'auth.login',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const tokens = await issueTokens(user, randomUUID(), meta);
      return { user: toPublicUser(user), tokens };
    },

    async refresh(refreshToken, meta) {
      if (refreshToken === undefined || refreshToken.length === 0) {
        throw new UnauthorizedError();
      }

      const presentedHash = hashRefreshToken(refreshToken);
      const session = await RefreshSessionModel.findOne({ tokenHash: presentedHash });
      if (session === null) {
        throw new UnauthorizedError();
      }

      const now = new Date();

      if (session.replacedByHash) {
        // This token was already rotated and is being presented again: a replay
        // of a stolen copy. Kill every session in the family.
        await RefreshSessionModel.updateMany(
          { familyId: session.familyId, revokedAt: { $exists: false } },
          { $set: { revokedAt: now } },
        );
        audit.record({
          action: 'auth.refresh_reuse_detected',
          outcome: 'failure',
          actorUserId: session.userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { familyId: session.familyId },
        });
        throw new RefreshTokenReusedError();
      }

      if (session.revokedAt) {
        // Revoked without rotation (logout, or collateral from a family kill).
        // Not a theft signal - just a dead session.
        throw new UnauthorizedError();
      }

      if (session.expiresAt <= now) {
        throw new UnauthorizedError();
      }

      const user = await UserModel.findById(session.userId);
      if (user === null) {
        throw new UnauthorizedError();
      }
      // This sign-in started before a password reset moved the version: it is over, whatever its row says.
      if (session.sessionVersion !== user.sessionVersion) {
        throw new UnauthorizedError();
      }
      if (user.status !== 'active') {
        throw new AccountSuspendedError();
      }

      const tokens = await issueTokens(user, session.familyId, meta);

      // Retire the presented token atomically. If another request rotated it
      // first, `updated` is null - treat that exactly like a replay.
      const updated = await RefreshSessionModel.findOneAndUpdate(
        { _id: session._id, revokedAt: { $exists: false } },
        { $set: { revokedAt: now, replacedByHash: hashRefreshToken(tokens.refreshToken) } },
      );
      if (updated === null) {
        await RefreshSessionModel.updateMany(
          { familyId: session.familyId, revokedAt: { $exists: false } },
          { $set: { revokedAt: now } },
        );
        throw new RefreshTokenReusedError();
      }

      return tokens;
    },

    async logout(refreshToken, meta) {
      if (refreshToken === undefined || refreshToken.length === 0) return;

      const session = await RefreshSessionModel.findOneAndUpdate(
        { tokenHash: hashRefreshToken(refreshToken), revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
      );

      if (session !== null) {
        audit.record({
          action: 'auth.logout',
          actorUserId: session.userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
    },
  };
};
