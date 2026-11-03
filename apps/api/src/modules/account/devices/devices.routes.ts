import { Router, type RequestHandler } from 'express';
import type { Env } from '../../../platform/env.js';
import { currentUser } from '../../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { refreshCookieOf } from '../../auth/session/cookies.js';
import { authRateLimit as limiter } from '../../auth/middleware/rate-limit.js';
import { metaOf } from '../../auth/middleware/request-meta.js';
import { endDeviceSchema, type EndDeviceInput } from './devices.schemas.js';
import type { DevicesService } from './devices.service.js';

export interface DevicesRouterDependencies {
  readonly env: Env;
  readonly service: DevicesService;
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/auth/sessions`, not under `/api/account`, for the reason `sign-out-others` is: the
 * refresh cookie is only ever sent to `/api/auth`, and both calls ask for it - the access cookie alone is a
 * 15-minute pass, and these reach the other sign-ins of the account.
 */
export const createDevicesRouter = ({
  env,
  service,
  requireAuth,
}: DevicesRouterDependencies): Router => {
  const router = Router();

  router.get('/', requireAuth, limiter(env, 60, 15), async (req, res) => {
    const devices = await service.list(currentUser(req).id, refreshCookieOf(req));
    res.set('Cache-Control', 'no-store');
    res.json({ devices });
  });

  router.post(
    '/end',
    requireAuth,
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(endDeviceSchema),
    async (req, res) => {
      await service.end(
        currentUser(req).id,
        refreshCookieOf(req),
        (req.body as EndDeviceInput).id,
        metaOf(req),
      );
      res.json({ ok: true });
    },
  );

  return router;
};
