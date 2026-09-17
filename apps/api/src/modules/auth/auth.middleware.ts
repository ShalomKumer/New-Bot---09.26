import type { RequestHandler } from 'express';
import type { UserRole } from '@app/shared';
import type { Env } from '../../platform/env.js';
import { ForbiddenError, UnauthorizedError } from '../../platform/http/errors.js';
import { UserModel } from '../users/user.model.js';
import { ACCESS_COOKIE } from './cookies.js';
import { createAccessTokenSigner } from './tokens.js';
import { toPublicUser, type PublicUser } from './auth.service.js';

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
 * from the token. That costs one indexed lookup, and buys instant effect for
 * suspensions and role changes - a demoted admin or a suspended account is cut
 * off on their very next request, not up to 15 minutes later.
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

      const user = await UserModel.findById(claims.sub);
      if (user === null) {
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

/** Must run after `requireAuth`. */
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
    next();
  };
