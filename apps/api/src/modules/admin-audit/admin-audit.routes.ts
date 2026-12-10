import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../platform/http/request-helpers.js';
import { parseQuery } from '../../platform/http/validate.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { listAuditQuerySchema } from './admin-audit.schemas.js';
import type { AdminAuditService } from './admin-audit.service.js';

export interface AdminAuditRouterDependencies {
  readonly service: AdminAuditService;
  readonly requireAuth: RequestHandler;
  /** The one budget of the operator's looks (`admin-looks/look-limit.ts`), shared by every window on people. */
  readonly lookLimit: RequestHandler;
}

/**
 * Mounted at `/api/admin/audit`: the operator's window on the security log. Read only - nothing here
 * changes an entry, and nothing can: the log is append-only. An admin without two-factor is refused by
 * `requireRole`, and every answer names people, so none is kept by any cache.
 */
export const createAdminAuditRouter = ({
  service,
  requireAuth,
  lookLimit,
}: AdminAuditRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'), lookLimit);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    const query = parseQuery(listAuditQuerySchema, req.query);
    res.json(await service.list(currentUser(req).id, query, metaOf(req)));
  });

  return router;
};
