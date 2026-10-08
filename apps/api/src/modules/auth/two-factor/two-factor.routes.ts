import { Router } from 'express';
import type { Env } from '../../../platform/env.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { challengeCookieOf, clearChallengeCookie, setAuthCookies } from '../cookies.js';
import { authRateLimit as limiter } from '../rate-limit.js';
import { metaOf } from '../request-meta.js';
import {
  completeTwoFactorLoginSchema,
  type CompleteTwoFactorLoginInput,
} from './two-factor.schemas.js';
import { SignInExpiredError, type TwoFactorLoginService } from './two-factor-login.service.js';

export interface TwoFactorLoginRouterDependencies {
  readonly env: Env;
  readonly service: TwoFactorLoginService;
}

/**
 * Mounted at `/api/auth/2fa`. Public like the login it finishes: what it needs is the challenge
 * cookie that a right password (or Google) issued, and a right code.
 */
export const createTwoFactorLoginRouter = ({
  env,
  service,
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
        const { user, tokens } = await service.complete(challengeCookieOf(req), code, metaOf(req));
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
