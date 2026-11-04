import { Router } from 'express';
import type { Env } from '../../../platform/env.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import type { SessionIssuer } from '../auth.service.js';
import {
  challengeCookieOf,
  clearChallengeCookie,
  refreshCookieOf,
  setAuthCookies,
} from '../session/cookies.js';
import { authRateLimit as limiter } from '../middleware/rate-limit.js';
import { metaOf } from '../middleware/request-meta.js';
import {
  completeTwoFactorLoginSchema,
  type CompleteTwoFactorLoginInput,
} from './two-factor.schemas.js';
import { SignInExpiredError, type TwoFactorLoginService } from './two-factor-login.service.js';

export interface TwoFactorLoginRouterDependencies {
  readonly env: Env;
  readonly service: TwoFactorLoginService;
  /** Ends the sign-in the browser held before this one (see `SessionIssuer.endPresentedSignIn`). */
  readonly sessions: SessionIssuer;
}

/**
 * Mounted at `/api/auth/2fa`. Public like the login it finishes: what it needs is the challenge
 * cookie that a right password (or Google) issued, and a right code.
 */
export const createTwoFactorLoginRouter = ({
  env,
  service,
  sessions,
}: TwoFactorLoginRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(completeTwoFactorLoginSchema),
    async (req, res, next) => {
      try {
        const { code } = req.body as CompleteTwoFactorLoginInput;
        const meta = metaOf(req);
        const { user, tokens } = await service.complete(challengeCookieOf(req), code, meta);
        await sessions.endPresentedSignIn(refreshCookieOf(req), meta);
        clearChallengeCookie(res, env);
        setAuthCookies(res, env, tokens);
        res.json({ user });
      } catch (error) {
        // A challenge that cannot be used is no use to keep either.
        if (error instanceof SignInExpiredError) clearChallengeCookie(res, env);
        next(error);
      }
    },
  );

  return router;
};
