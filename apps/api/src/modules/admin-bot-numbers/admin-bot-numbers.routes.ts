import { Router, type RequestHandler } from 'express';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import type { AdminBotNumbersService } from './admin-bot-numbers.service.js';

export interface AdminBotNumbersRouterDependencies {
  readonly service: AdminBotNumbersService;
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/admin/bot-numbers`: the operator's window on the numbers of a person's bots. Read only. An admin without two-factor is
 * refused by `requireRole`, every look is recorded before it is answered (`admin.bot_numbers`), and every answer carries personal data,
 * so none is kept by any cache. The path is the PERSON's id, never a bot's: the operator reads people, as everywhere else.
 */
export const createAdminBotNumbersRouter = ({
  service,
  requireAuth,
}: AdminBotNumbersRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.ofPerson(currentUser(req).id, idParam(req), metaOf(req)));
  });

  return router;
};
