import { Router, type RequestHandler } from 'express';
import { NotFoundError } from '../../platform/http/errors.js';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { parseQuery, requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { OBJECT_ID_PATTERN } from '../admin-users/admin-users.schemas.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { listMessagesQuerySchema, markHandledBodySchema } from './admin-messages.schemas.js';
import type { AdminMessagesService } from './admin-messages.service.js';

export interface AdminMessagesRouterDependencies {
  readonly service: AdminMessagesService;
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/admin/messages`: the operator's inbox. An admin without two-factor is refused by
 * `requireRole`, and every answer carries what strangers wrote, so none is kept by any cache. The one write
 * marks a message handled; nothing here changes a person.
 */
export const createAdminMessagesRouter = ({
  service,
  requireAuth,
}: AdminMessagesRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    const query = parseQuery(listMessagesQuerySchema, req.query);
    res.json(await service.list(currentUser(req).id, query, metaOf(req)));
  });

  router.post(
    '/:id/handled',
    requireJsonBody,
    validateBody(markHandledBodySchema),
    async (req, res) => {
      const id = idParam(req);
      // An id that is not one the database makes is a message that is not there, not a malformed request.
      if (!OBJECT_ID_PATTERN.test(id)) throw new NotFoundError();
      res.json(await service.markHandled(currentUser(req).id, id, metaOf(req)));
    },
  );

  return router;
};
