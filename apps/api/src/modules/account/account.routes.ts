import { Router, type RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { currentUser } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { REFRESH_COOKIE, setAuthCookies } from '../auth/cookies.js';
import { authRateLimit as limiter } from '../auth/rate-limit.js';
import { metaOf } from '../auth/request-meta.js';
import {
  changePasswordSchema,
  endOtherSessionsSchema,
  updateAccountSchema,
  type ChangePasswordInput,
  type UpdateAccountInput,
} from './account.schemas.js';
import type { AccountService } from './account.service.js';

export interface AccountRouterDependencies {
  readonly env: Env;
  readonly service: AccountService;
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/account`. The signed-in user manages their own account here; there is no id in
 * any path - the account is always the one the session belongs to.
 */
export const createAccountRouter = ({
  env,
  service,
  requireAuth,
}: AccountRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json(await service.get(currentUser(req).id));
  });

  router.patch(
    '/',
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(updateAccountSchema),
    async (req, res) => {
      const { displayName } = req.body as UpdateAccountInput;
      const user = await service.rename(currentUser(req).id, displayName, metaOf(req));
      res.json({ user });
    },
  );

  router.post(
    '/password',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(changePasswordSchema),
    async (req, res) => {
      const tokens = await service.changePassword(
        currentUser(req).id,
        req.body as ChangePasswordInput,
        metaOf(req),
      );
      // Every session ended with the old password - this browser gets a fresh one.
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    },
  );

  return router;
};

/**
 * Mounted at `/api/auth/sign-out-others`, not under `/api/account`: the refresh cookie is only ever
 * sent to `/api/auth`, and this action must see it. It mints a long-lived session, so it needs the
 * caller to hold one (the access cookie alone is worth 15 minutes).
 */
export const createSignOutOthersRouter = ({
  env,
  service,
  requireAuth,
}: AccountRouterDependencies): Router => {
  const router = Router();

  router.post(
    '/',
    requireAuth,
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(endOtherSessionsSchema),
    async (req, res) => {
      const cookies = req.cookies as Record<string, string | undefined> | undefined;
      const tokens = await service.endOtherSessions(
        currentUser(req).id,
        cookies?.[REFRESH_COOKIE],
        metaOf(req),
      );
      setAuthCookies(res, env, tokens);
      res.json({ ok: true });
    },
  );

  return router;
};
