import { Router, type RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { idParam } from '../../platform/http/request-helpers.js';
import { parseQuery } from '../../platform/http/validate.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { userRateLimit } from '../auth/middleware/rate-limit.js';
import { strategySignalsQuerySchema } from './strategy-signals.schemas.js';
import type { StrategySignalsService } from './strategy-signals.service.js';

export interface StrategySignalsRouterDependencies {
  readonly env: Env;
  readonly service: StrategySignalsService;
  /** A signed-in, verified person who has accepted the documents in force (the same gate as the rest of the product). */
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/bots`, beside the catalog: `GET /:id/signals`, the history of a strategy that is in the catalog. Read only. The gates are
 * on the route itself and not on the router, so a path this router does not own passes through it untouched.
 */
export const createStrategySignalsRouter = ({
  env,
  service,
  requireAuth,
}: StrategySignalsRouterDependencies): Router => {
  const router = Router();
  const limit = userRateLimit(env, 120, 15);

  router.get('/:id/signals', requireAuth, limit, async (req, res) => {
    const query = parseQuery(strategySignalsQuerySchema, req.query);
    res.json(await service.forUser(idParam(req), query));
  });

  return router;
};

/** Mounted at `/api/admin/bots`: the same history for the operator, for a strategy of any state. An admin without two-factor is refused. */
export const createAdminStrategySignalsRouter = ({
  env,
  service,
  requireAuth,
}: StrategySignalsRouterDependencies): Router => {
  const router = Router();
  const limit = userRateLimit(env, 120, 15);

  router.get('/:id/signals', requireAuth, requireRole('admin'), limit, async (req, res) => {
    const query = parseQuery(strategySignalsQuerySchema, req.query);
    res.json(await service.forAdmin(idParam(req), query));
  });

  return router;
};
