import { Router, type RequestHandler } from 'express';
import { saveTimeframesSchema, type SaveTimeframesInput } from '@app/shared';
import { currentUser } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import type { TimeframeService } from './timeframe.service.js';

export interface TimeframeRouterDependencies {
  readonly service: TimeframeService;
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/admin/timeframes`. Reading and changing the list are both the operator's, with two-factor (`requireRole('admin')`
 * asks for it): the list is the operator's setting, and the Hebrew words of a value are made by the page from the value itself.
 */
export const createAdminTimeframesRouter = ({
  service,
  requireAuth,
}: TimeframeRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));

  router.get('/', async (_req, res) => {
    res.json({ list: await service.get() });
  });

  router.put('/', requireJsonBody, validateBody(saveTimeframesSchema), async (req, res) => {
    const admin = currentUser(req);
    const list = await service.save(req.body as SaveTimeframesInput, admin.id, metaOf(req));
    res.json({ list });
  });

  return router;
};
