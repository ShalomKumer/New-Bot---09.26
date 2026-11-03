import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import type { AccountLegalDocument, UserRole, UserStatus } from '@app/shared';
import { isDuplicateKeyOn } from '../../platform/db/mongo-errors.js';
import type { Env } from '../../platform/env.js';
import type { Logger } from '../../platform/logger.js';
import { AppError, ConflictError, UnauthorizedError } from '../../platform/http/errors.js';
import { createAuditService } from '../audit/audit.service.js';
import { whyAddressIsUnavailable } from '../account/email-change/address-availability.js';
import { AddressClaimableError, holderIsClaimable } from './address-claim/release-address.js';
import { createLegalService } from '../legal/legal.service.js';
import { legalPendingOf } from '../legal/legal-state.js';
import { UserModel } from '../users/user.model.js';
import type { IssuedTokens } from './session/cookies.js';
import { claimPasswordAttempt, clearFailedPasswords } from './password/lockout.js';
import { getDummyHash, hashPassword, verifyPassword } from './password/password.js';
import { RefreshSessionModel } from './session/refresh-session.model.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { refreshExpiryOf, signInIsWithinLimit } from './session/session-lifetime.js';
import { endSignInOf } from './session/sessions.js';
import { createChallenge } from './two-factor/challenge.js';
import {
  createAccessTokenSigner,
  generateRefreshToken,
  hashRefreshToken,
} from './session/tokens.js';

export { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from './password/lockout.js';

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
  /** The documents this account still has to accept: while any is listed, the product is closed. */
  readonly legalPending: readonly AccountLegalDocument[];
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

/**
 * How a sign-in ends once the FIRST factor (the password, or Google) is proven: a session, or - for
 * an account with two-factor on - a challenge that only a right code turns into one.
 */
export type SignInOutcome =
  | { readonly kind: 'session'; readonly user: PublicUser; readonly tokens: IssuedTokens }
  | { readonly kind: 'two_factor'; readonly challengeToken: string };

/** Anything that can start a session for an already-authenticated user (e.g. Google sign-in). */
export interface SessionIssuer {
  /**
   * Starts a brand-new session family. The caller has ALREADY verified who this is - ALL of it,
   * the second factor included. A first factor alone goes through `startSignIn`.
   *
   * The 30-day limit counts from now, because a proof was just given. `continuing` is for the one caller that
   * gives no proof - the sign-out of the other devices, which asks for none: its new family carries the moment
   * the sign-in it came from began, or pressing the button would be a way to stay signed in for ever.
   */
  issueSession(
    user: UserLike,
    meta: RequestMeta,
    continuing?: { readonly signedInAt: Date },
  ): Promise<IssuedTokens>;
  /**
   * The first factor is proven. An account with two-factor on gets a challenge and NO session; any
   * other gets its session. Every way of signing in that is not the second factor itself ends here.
   */
  startSignIn(user: UserLike, meta: RequestMeta): Promise<SignInOutcome>;
  /**
   * A person has just signed in - in a browser that may still hold a sign-in, the same account's or another's.
   * Ends the sign-in behind the refresh cookie it presented (all of it), so that it does not stay live in the
   * database as a device nobody holds: in the account's list of devices, and good for a copy of its cookies, for
   * up to 30 days. Called by every route that sets the cookies of a NEW sign-in, after the sign-in succeeded and
   * before its cookies are sent; a failed one ends nothing. Recorded as `auth.session_replaced`. Best effort: a
   * failure to end it is logged and the sign-in goes on (the old one then ends on its own limits).
   */
  endPresentedSignIn(refreshToken: string | undefined, meta: RequestMeta): Promise<void>;
}

export interface AuthService extends SessionIssuer {
  register(input: RegisterInput, meta: RequestMeta): Promise<AuthResult>;
  login(input: LoginInput, meta: RequestMeta): Promise<SignInOutcome>;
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
  termsVersion?: string | null | undefined;
  privacyVersion?: string | null | undefined;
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
  legalPending: legalPendingOf(user),
  createdAt: user.createdAt ?? new Date(0),
});

export const createAuthService = ({ env, logger }: { env: Env; logger: Logger }): AuthService => {
  const signer = createAccessTokenSigner(env.JWT_SECRET);
  const audit = createAuditService(logger);
  const legal = createLegalService({ logger });

  /**
   * Mint an access token and persist a new refresh session in the given family. `signedInAt` is when the sign-in
   * began: now for a new one, the sign-in's own for a renewal - it never moves (`session-lifetime.ts`).
   */
  const issueTokens = async (
    user: UserLike,
    familyId: string,
    meta: RequestMeta,
    signedInAt: Date,
    now: Date = new Date(),
  ): Promise<IssuedTokens> => {
    const refreshToken = generateRefreshToken();
    const expiresAt = refreshExpiryOf(signedInAt, now);

    await RefreshSessionModel.create({
      userId: user._id,
      tokenHash: hashRefreshToken(refreshToken),
      familyId,
      sessionVersion: user.sessionVersion,
      signedInAt,
      expiresAt,
      ...(meta.ip !== undefined ? { ip: meta.ip } : {}),
      ...(meta.userAgent !== undefined ? { userAgent: meta.userAgent } : {}),
    });

    const accessToken = await signer.sign({
      sub: user._id.toString(),
      role: user.role,
      sv: user.sessionVersion,
      fid: familyId,
    });
    return { accessToken, refreshToken, refreshExpiresAt: expiresAt };
  };

  const issueSession = (
    user: UserLike,
    meta: RequestMeta,
    continuing?: { readonly signedInAt: Date },
  ): Promise<IssuedTokens> => {
    // One instant: a new sign-in begins at the moment its first token is issued.
    const now = new Date();
    return issueTokens(user, randomUUID(), meta, continuing?.signedInAt ?? now, now);
  };

  const startSignIn = async (user: UserLike, meta: RequestMeta): Promise<SignInOutcome> => {
    if (user.twoFactorEnabled) {
      return { kind: 'two_factor', challengeToken: await createChallenge(user) };
    }
    return { kind: 'session', user: toPublicUser(user), tokens: await issueSession(user, meta) };
  };

  return {
    issueSession,
    startSignIn,

    async endPresentedSignIn(refreshToken, meta) {
      let ended;
      try {
        ended = await endSignInOf(refreshToken);
      } catch (error) {
        // Housekeeping after a sign-in that already succeeded: the new cookies overwrite the old ones, so nothing on
        // the device reaches the old sign-in either way, and failing here would throw away a single-use code or a
        // challenge for nothing. The old sign-in then ends on its own limits (7 days unused, 30 at most).
        logger.error({ err: error }, 'Could not end the sign-in the browser held before this one');
        return;
      }
      if (ended === null) return;
      audit.record({
        action: 'auth.session_replaced',
        actorUserId: ended.userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    },

    async register(input, meta) {
      const refuseTaken = (reason: string): never => {
        audit.record({
          action: 'auth.register',
          outcome: 'failure',
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: { reason },
        });
        throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
      };

      // Before anything is looked up or made: a page that shows old texts creates no account.
      legal.assertCurrent(input.legal);

      const unavailable = await whyAddressIsUnavailable(input.email);
      if (unavailable !== null) {
        // An address held by an account that never verified it is not "taken" for good: whoever controls
        // the inbox can claim it (`address-claim`). Nothing is created here - the route mails the link.
        if (unavailable === 'email_taken' && (await holderIsClaimable(input.email))) {
          audit.record({
            action: 'auth.register',
            outcome: 'failure',
            ip: meta.ip,
            userAgent: meta.userAgent,
            metadata: { reason: 'address_claimable' },
          });
          throw new AddressClaimableError();
        }
        return refuseTaken(unavailable);
      }

      // (`address-claim.service.ts` makes an account the same way, verified: keep the two in step.)
      // The evidence goes first, under the id the account is about to get, and the account is created
      // WITH its flags in one write: it is never open without proof, and a failure to write the proof
      // creates no account (the person simply sends the form again). The cost is a row for an account
      // that was never made, when the unique index below then loses a race for the address.
      const _id = new Types.ObjectId();
      const passwordHash = await hashPassword(input.password);
      await legal.recordAccountConsents(_id, input.legal, 'register', meta);

      // The unique index has the last word: another registration - or a correction
      // (`EmailVerificationService.correctEmail`) - may take the address between the look above and here.
      let user;
      try {
        user = await UserModel.create({
          _id,
          email: input.email,
          displayName: input.displayName,
          passwordHash,
          termsVersion: input.legal.terms,
          privacyVersion: input.legal.privacy,
        });
      } catch (error) {
        if (isDuplicateKeyOn(error, 'email')) return refuseTaken('email_taken_meanwhile');
        throw error;
      }
      audit.record({
        action: 'auth.register',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const tokens = await issueSession(user, meta);
      return { user: toPublicUser(user), tokens };
    },

    async login(input, meta) {
      const user = await UserModel.findOne({ email: input.email }).select('+passwordHash');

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

      // The attempt is claimed BEFORE the password is looked at (see `claimPasswordAttempt`): a
      // lock set by the guesses in flight stops the rest of them, and a locked account is refused
      // by the claim itself.
      const attempt = await claimPasswordAttempt(user._id);
      if (attempt === null) {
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
        audit.record({
          action: 'auth.login',
          outcome: 'failure',
          actorUserId: user._id,
          ip: meta.ip,
          userAgent: meta.userAgent,
          metadata: {
            reason: 'wrong_password',
            failedLoginCount: attempt.failedLoginCount,
            locked: attempt.locked,
          },
        });
        throw new InvalidCredentialsError();
      }

      if (user.status !== 'active') {
        // The password was right: the guesses before it are forgiven, whatever the answer is.
        await clearFailedPasswords(user._id);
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

      // With two-factor on, signing in is not done yet: `lastLoginAt` is stamped when the code is.
      await UserModel.updateOne(
        { _id: user._id },
        {
          $set: {
            failedLoginCount: 0,
            ...(user.twoFactorEnabled ? {} : { lastLoginAt: new Date() }),
          },
          $unset: { lockedUntil: 1 },
        },
      );

      audit.record({
        action: user.twoFactorEnabled ? 'auth.two_factor_challenge' : 'auth.login',
        actorUserId: user._id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return startSignIn(user, meta);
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
      // 30 days from the sign-in, however much it was used. `expiresAt` already says so for a row made since;
      // this also refuses one made before the limit existed (no `signedInAt`).
      if (!signInIsWithinLimit(session.signedInAt, now)) {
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

      const tokens = await issueTokens(user, session.familyId, meta, session.signedInAt);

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
      // The token may already be rotated away: another tab refreshed a moment before this request, and its
      // answer (the new cookies) can reach the browser AFTER this one's (the cleared cookies). So the sign-out
      // ends the whole sign-in - every row of the family, whichever of its tokens was presented - and not only
      // the row of that token, or the browser would be left holding a session this request meant to end.
      // A family is one browser's sign-in; the other devices of the account are other families.
      const ended = await endSignInOf(refreshToken);

      // Recorded once: signing out twice (two tabs) is not two events.
      if (ended !== null) {
        audit.record({
          action: 'auth.logout',
          actorUserId: ended.userId,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
    },
  };
};
