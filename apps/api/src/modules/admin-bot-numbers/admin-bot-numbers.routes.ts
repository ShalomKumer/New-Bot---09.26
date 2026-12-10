import { Router, type RequestHandler } from 'express';
import type { Env } from '../../platform/env.js';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { userRateLimit } from '../auth/middleware/rate-limit.js';
import type { AdminBotNumbersService } from './admin-bot-numbers.service.js';

export interface AdminBotNumbersRouterDependencies {
  readonly env: Env;
  readonly service: AdminBotNumbersService;
  readonly requireAuth: RequestHandler;
  /** The one budget of the operator's looks (`admin-looks/look-limit.ts`), shared by every window on people. */
  readonly lookLimit: RequestHandler;
}

/**
 * Mounted at `/api/admin/bot-numbers`: the operator's window on the numbers of a person's bots. Read only. An admin without two-factor is
 * refused by `requireRole`, every look is recorded before it is answered (`admin.bot_numbers`), and every answer carries personal data,
 * so none is kept by any cache. The path is the PERSON's id, never a bot's: the operator reads people, as everywhere else.
 */
export const createAdminBotNumbersRouter = ({
  env,
  service,
  requireAuth,
  lookLimit,
}: AdminBotNumbersRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'), lookLimit);
  // Each look walks every order of every bot of one person: a limit of its own on top of the shared budget of the looks.
  router.use(userRateLimit(env, 60, 15));
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.ofPerson(currentUser(req).id, idParam(req), metaOf(req)));
  });

  return router;
};
