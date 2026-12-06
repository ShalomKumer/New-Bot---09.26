import { Router, type RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { parseQuery } from '../../platform/http/validate.js';
import { userRateLimit } from '../auth/middleware/rate-limit.js';
import { botTradesQuerySchema } from './bot-trades.schemas.js';
import type { BotTradesService } from './bot-trades.service.js';

export interface BotTradesRouterDependencies {
  readonly env: Env;
  readonly service: BotTradesService;
  /**
   * A signed-in, verified person who has accepted the documents in their current versions: the list is read after accepting, like the bot's
   * numbers (seeing, pausing and deleting a bot stay open; reading what it traded is none of those).
   */
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/bot-trades`. Read only, scoped to the caller's own bots: another person's bot reads exactly like one that does not exist.
 * The answer is built from named fields only (`@app/shared`, `BotTradesPage`) - never an order's raw record, an exchange id or a key.
 */
export const createBotTradesRouter = ({
  env,
  service,
  requireAuth,
}: BotTradesRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);
  // Each read is a page of the bot's orders: a limit for the person, apart from the one for the whole server.
  router.use(userRateLimit(env, 120, 15));

  router.get('/:id', async (req, res) => {
    const query = parseQuery(botTradesQuerySchema, req.query);
    res.json(await service.forBot(currentUser(req).id, idParam(req), query));
  });

  return router;
};
