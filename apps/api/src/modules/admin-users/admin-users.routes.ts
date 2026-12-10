import { Router, type RequestHandler } from 'express';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { parseQuery } from '../../platform/http/validate.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { listUsersQuerySchema } from './admin-users.schemas.js';
import type { AdminUsersService } from './admin-users.service.js';

export interface AdminUsersRouterDependencies {
  readonly service: AdminUsersService;
  readonly requireAuth: RequestHandler;
  /** The one budget of the operator's looks (`admin-looks/look-limit.ts`), shared by every window on people. */
  readonly lookLimit: RequestHandler;
}

/**
 * Mounted at `/api/admin/users`: the operator's window on the people who have an account. Read only -
 * there is no action on a person here. An admin without two-factor is refused by `requireRole`, and
 * every answer carries personal data, so none is kept by any cache.
 */
export const createAdminUsersRouter = ({
  service,
  requireAuth,
  lookLimit,
}: AdminUsersRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'), lookLimit);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    const query = parseQuery(listUsersQuerySchema, req.query);
    res.json(await service.list(currentUser(req).id, query, metaOf(req)));
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.get(currentUser(req).id, idParam(req), metaOf(req)));
  });

  return router;
};
