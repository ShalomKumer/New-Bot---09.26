import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../platform/http/request-helpers.js';
import { parseQuery } from '../../platform/http/validate.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { consentsReportQuerySchema } from './admin-consents.schemas.js';
import type { AdminConsentsService } from './admin-consents.service.js';

export interface AdminConsentsRouterDependencies {
  readonly service: AdminConsentsService;
  readonly requireAuth: RequestHandler;
  /** The one budget of the operator's looks (`admin-looks/look-limit.ts`), shared by every window on people. */
  readonly lookLimit: RequestHandler;
}

/**
 * Mounted at `/api/admin/consents`: how many accounts accepted the documents in force. Read only, counts
 * only - no address, name or id leaves it. The same gate as the rest of the operator's window: an admin
 * without two-factor is refused by `requireRole`.
 */
export const createAdminConsentsRouter = ({
  service,
  requireAuth,
  lookLimit,
}: AdminConsentsRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'), lookLimit);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    parseQuery(consentsReportQuerySchema, req.query);
    res.json(await service.report(currentUser(req).id, metaOf(req)));
  });

  return router;
};
