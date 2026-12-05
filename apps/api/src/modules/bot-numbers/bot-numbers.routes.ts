import { Router, type RequestHandler } from 'express';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import type { Env } from '../../platform/env.js';
import { userRateLimit } from '../auth/middleware/rate-limit.js';
import type { BotNumbersService } from './bot-numbers.service.js';

export interface BotNumbersRouterDependencies {
  readonly env: Env;
  readonly service: BotNumbersService;
  /**
   * A signed-in, verified person who has accepted the documents in their current versions. The numbers are NOT among what stays open to
   * an account that has not accepted (seeing, pausing and deleting a bot are): they are read after the person accepts again
   * (docs/engine.md, ADR-12).
   */
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/bot-numbers`. Read only, and every route is scoped to the caller's own bots: another person's bot reads exactly like one that
 * does not exist. The answer is built from named fields only (`@app/shared`, `BotNumbers`) - never an order, an exchange id or a key.
 */
export const createBotNumbersRouter = ({
  env,
  service,
  requireAuth,
}: BotNumbersRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);
  // Each read is a walk of the bot's orders: a limit for the person, apart from the one for the whole server.
  router.use(userRateLimit(env, 60, 15));

  // The home's answer: every bot of the person, and the totals of each network.
  router.get('/', async (req, res) => {
    res.json(await service.forPerson(currentUser(req).id));
  });

  router.get('/:id', async (req, res) => {
    const numbers = await service.forBot(currentUser(req).id, idParam(req));
    res.json({ numbers });
  });

  return router;
};
