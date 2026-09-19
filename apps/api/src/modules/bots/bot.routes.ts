import { Router, type Request, type RequestHandler } from 'express';
import { NotFoundError, UnauthorizedError } from '../../platform/http/errors.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { requireRole } from '../auth/auth.middleware.js';
import type { PublicUser } from '../auth/auth.service.js';
import { metaOf } from '../auth/request-meta.js';
import {
  changeBotStatusSchema,
  createBotSchema,
  rotateBotSecretSchema,
  updateBotSchema,
  type ChangeBotStatusInput,
  type CreateBotInput,
  type UpdateBotInput,
} from './bot.schemas.js';
import type { BotService } from './bot.service.js';

export interface BotRouterDependencies {
  readonly service: BotService;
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

/** Mounted at `/api/admin/bots`. Publishing and editing bots is admin-only. */
export const createAdminBotsRouter = ({ service, requireAuth }: BotRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));

  router.post('/', requireJsonBody, validateBody(createBotSchema), async (req, res) => {
    const admin = currentUser(req);
    const { bot, webhookSecret } = await service.create(
      req.body as CreateBotInput,
      admin.id,
      metaOf(req),
    );
    res.status(201).json({ bot, webhookSecret });
  });

  router.get('/', async (_req, res) => {
    const bots = await service.listAdmin();
    res.json({ bots });
  });

  router.get('/:id', async (req, res) => {
    const bot = await service.getAdmin(idParam(req));
    res.json({ bot });
  });

  router.patch('/:id', requireJsonBody, validateBody(updateBotSchema), async (req, res) => {
    const admin = currentUser(req);
    const bot = await service.update(
      idParam(req),
      req.body as UpdateBotInput,
      admin.id,
      metaOf(req),
    );
    res.json({ bot });
  });

  router.patch(
    '/:id/status',
    requireJsonBody,
    validateBody(changeBotStatusSchema),
    async (req, res) => {
      const admin = currentUser(req);
      const bot = await service.changeStatus(
        idParam(req),
        req.body as ChangeBotStatusInput,
        admin.id,
        metaOf(req),
      );
      res.json({ bot });
    },
  );

  router.post(
    '/:id/rotate-secret',
    requireJsonBody,
    validateBody(rotateBotSecretSchema),
    async (req, res) => {
      const admin = currentUser(req);
      const { bot, webhookSecret } = await service.rotateSecret(
        idParam(req),
        admin.id,
        metaOf(req),
      );
      res.json({ bot, webhookSecret });
    },
  );

  router.delete('/:id', async (req, res) => {
    const admin = currentUser(req);
    await service.remove(idParam(req), admin.id, metaOf(req));
    res.status(204).end();
  });

  return router;
};

/** Mounted at `/api/bots`. Read-only catalog for any signed-in user. */
export const createBotsCatalogRouter = ({
  service,
  requireAuth,
}: BotRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (_req, res) => {
    const bots = await service.listCatalog();
    res.json({ bots });
  });

  router.get('/:id', async (req, res) => {
    const bot = await service.getCatalog(idParam(req));
    res.json({ bot });
  });

  return router;
};
