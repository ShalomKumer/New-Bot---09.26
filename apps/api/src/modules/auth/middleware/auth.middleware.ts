import type { RequestHandler } from 'express';
import type { UserRole } from '@app/shared';
import type { Env } from '../../../platform/env.js';
import { AppError, ForbiddenError, UnauthorizedError } from '../../../platform/http/errors.js';
import { UserModel } from '../../users/user.model.js';
import { ACCESS_COOKIE } from '../session/cookies.js';
import { isSignInLive } from '../session/sessions.js';
import { createAccessTokenSigner } from '../session/tokens.js';
import { toPublicUser, type PublicUser } from '../auth.service.js';
import { isActingAdmin } from './admin-access.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth`. Absent on public routes. */
      user?: PublicUser;
    }
  }
}

/**
 * Authenticate the request from the access cookie.
 *
 * The user is reloaded from the database on every request rather than trusted
 * from the token, and so is the sign-in the token belongs to. That costs two
 * indexed lookups, and buys instant effect for suspensions, role changes and
 * sign-outs - a demoted admin, a suspended account or a signed-out browser is
 * cut off on the very next request, not up to 15 minutes later.
 */
export const createRequireAuth = (env: Env): RequestHandler => {
  const signer = createAccessTokenSigner(env.JWT_SECRET);

  return async (req, _res, next) => {
    try {
      const cookies = req.cookies as Record<string, string | undefined> | undefined;
      const token = cookies?.[ACCESS_COOKIE];
      if (token === undefined || token.length === 0) {
        next(new UnauthorizedError());
        return;
      }

      const claims = await signer.verify(token);
      if (claims === null) {
        next(new UnauthorizedError());
        return;
      }

      // Two indexed reads that do not depend on each other: the account, and whether the sign-in the token was
      // minted for is still alive. Together, so authenticating costs one round trip to the database, not two.
      const [user, signInLive] = await Promise.all([
        UserModel.findById(claims.sub),
        isSignInLive(claims.sub, claims.fid),
      ]);
      if (user === null) {
        next(new UnauthorizedError());
        return;
      }
      // A password reset bumps the version: tokens minted before it are dead on the spot.
      if (claims.sv !== user.sessionVersion) {
        next(new UnauthorizedError());
        return;
      }
      // The sign-in it was minted for is over (signed out, the device ended, the family killed): so is the
      // token, although it has minutes left. Otherwise a cookie that outlived a sign-out could still be used.
      if (!signInLive) {
        next(new UnauthorizedError());
        return;
      }
      if (user.status !== 'active') {
        next(new ForbiddenError('This account is suspended'));
        return;
      }

      req.user = toPublicUser(user);
      next();
    } catch (error) {
      next(error);
    }
  };
};

export class EmailNotVerifiedError extends AppError {
  constructor() {
    super('Verify your email to continue', 403, 'EMAIL_NOT_VERIFIED');
  }
}

/**
 * Must run after `requireAuth`. Blocks every product route (bots, exchange
 * accounts, connections, ...) until the account's email is verified - the
 * site has no unverified-but-otherwise-functional tier. `/api/auth/*` never
 * uses this, so an unverified user can still reach `/me`, resend the link,
 * or log out.
 */
export const requireVerifiedEmail: RequestHandler = (req, _res, next) => {
  if (req.user === undefined) {
    next(new UnauthorizedError());
    return;
  }
  if (!req.user.emailVerified) {
    next(new EmailNotVerifiedError());
    return;
  }
  next();
};

/** An admin who has not turned on two-factor authentication: nothing an admin does is open to them. */
export class TwoFactorRequiredError extends AppError {
  constructor() {
    super('Turn on two-factor authentication to use admin features', 403, 'TWO_FACTOR_REQUIRED');
  }
}

/**
 * Must run after `requireAuth`.
 *
 * A route that only an admin may use also needs the admin to have two-factor on: the role alone
 * (which a password can lose to a stranger) is not enough to act for every user's bots. An admin
 * without it still signs in and uses the site as anyone else does - it is the admin routes that close.
 */
export const requireRole =
  (...roles: readonly UserRole[]): RequestHandler =>
  (req, _res, next) => {
    if (req.user === undefined) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new ForbiddenError());
      return;
    }
    if (req.user.role === 'admin' && !roles.includes('user') && !isActingAdmin(req.user)) {
      next(new TwoFactorRequiredError());
      return;
    }
    next();
  };
