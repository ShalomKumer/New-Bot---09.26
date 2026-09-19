import { Router, type RequestHandler } from 'express';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { metaOf } from '../auth/request-meta.js';
import {
  changeConnectionStatusSchema,
  createConnectionSchema,
  type ChangeConnectionStatusInput,
  type CreateConnectionInput,
} from './connection.schemas.js';
import type { ConnectionService } from './connection.service.js';

export interface ConnectionRouterDependencies {
  readonly service: ConnectionService;
  readonly requireAuth: RequestHandler;
}

/** Mounted at `/api/connections`. Every route is scoped to the caller's own connections. */
export const createConnectionsRouter = ({
  service,
  requireAuth,
}: ConnectionRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.post('/', requireJsonBody, validateBody(createConnectionSchema), async (req, res) => {
    const user = currentUser(req);
    const connection = await service.create(
      req.body as CreateConnectionInput,
      user.id,
      metaOf(req),
    );
    res.status(201).json({ connection });
  });

  router.get('/', async (req, res) => {
    const user = currentUser(req);
    const connections = await service.list(user.id);
    res.json({ connections });
  });

  router.get('/:id', async (req, res) => {
    const user = currentUser(req);
    const connection = await service.get(idParam(req), user.id);
    res.json({ connection });
  });

  router.patch(
    '/:id/status',
    requireJsonBody,
    validateBody(changeConnectionStatusSchema),
    async (req, res) => {
      const user = currentUser(req);
      const connection = await service.changeStatus(
        idParam(req),
        req.body as ChangeConnectionStatusInput,
        user.id,
        metaOf(req),
      );
      res.json({ connection });
    },
  );

  router.delete('/:id', async (req, res) => {
    const user = currentUser(req);
    await service.remove(idParam(req), user.id, metaOf(req));
    res.status(204).end();
  });

  return router;
};
