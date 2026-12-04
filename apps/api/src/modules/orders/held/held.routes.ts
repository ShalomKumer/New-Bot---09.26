import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { Env } from '../../../platform/env.js';
import { currentUser, idParam } from '../../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { authRateLimit as limiter } from '../../auth/middleware/rate-limit.js';
import { metaOf } from '../../auth/middleware/request-meta.js';
import type { HeldOrderService } from './held.types.js';

export interface HeldOrderRouterDependencies {
  readonly env: Env;
  readonly service: HeldOrderService;
  /** A signed-in person with a verified address. NOT the gate of the documents: see below. */
  readonly requireAuth: RequestHandler;
}

/** The two decisions carry no body. They still must be JSON and still refuse anything in it. */
const noBody = z.object({}).strict();

/**
 * Mounted at `/api/held-orders`: the orders that wait for their owner after their exchange did not answer or refused the bot's key (docs/engine.md, ADR-7 and ADR-10). Every route
 * is scoped to the caller's own orders (the owner is in every query; another's reads like a missing one), and all of it is open to an account that
 * has not accepted the newest documents, like the proposals: a waiting sell may be the way out of a position.
 */
export const createHeldOrdersRouter = ({
  env,
  service,
  requireAuth,
}: HeldOrderRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json({ orders: await service.list(currentUser(req).id) });
  });

  router.post(
    '/:id/resume',
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(noBody),
    async (req, res) => {
      await service.resume(idParam(req), currentUser(req).id, metaOf(req));
      res.status(204).end();
    },
  );

  router.post(
    '/:id/dismiss',
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(noBody),
    async (req, res) => {
      await service.dismiss(idParam(req), currentUser(req).id, metaOf(req));
      res.status(204).end();
    },
  );

  return router;
};
