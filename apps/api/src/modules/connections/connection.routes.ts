import { Router, type Request, type RequestHandler } from 'express';
import { NotFoundError, UnauthorizedError } from '../../platform/http/errors.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import type { PublicUser } from '../auth/auth.service.js';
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

/** The signed-in user. `requireAuth` runs first, so this is a type guard, not a check. */
const currentUser = (req: Request): PublicUser => {
  if (req.user === undefined) throw new UnauthorizedError();
  return req.user;
};

/** Express guarantees this on a matched `:id` route; only the type needs convincing. */
const idParam = (req: Request): string => {
  const id = req.params['id'];
  if (typeof id !== 'string') throw new NotFoundError();
  return id;
};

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
