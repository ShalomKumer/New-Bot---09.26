import { Router, type Request, type RequestHandler } from 'express';
import { NotFoundError, UnauthorizedError } from '../../platform/http/errors.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import type { PublicUser } from '../auth/auth.service.js';
import { metaOf } from '../auth/request-meta.js';
import {
  createExchangeAccountSchema,
  updateExchangeAccountSchema,
  type CreateExchangeAccountInput,
  type UpdateExchangeAccountInput,
} from './exchange-account.schemas.js';
import type { ExchangeAccountService } from './exchange-account.service.js';

export interface ExchangeAccountRouterDependencies {
  readonly service: ExchangeAccountService;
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

/** Mounted at `/api/exchange-accounts`. Every route is scoped to the caller's own accounts. */
export const createExchangeAccountsRouter = ({
  service,
  requireAuth,
}: ExchangeAccountRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.post(
    '/',
    requireJsonBody,
    validateBody(createExchangeAccountSchema),
    async (req, res) => {
      const user = currentUser(req);
      const account = await service.create(
        req.body as CreateExchangeAccountInput,
        user.id,
        metaOf(req),
      );
      res.status(201).json({ exchangeAccount: account });
    },
  );

  router.get('/', async (req, res) => {
    const user = currentUser(req);
    const accounts = await service.list(user.id);
    res.json({ exchangeAccounts: accounts });
  });

  router.get('/:id', async (req, res) => {
    const user = currentUser(req);
    const account = await service.get(idParam(req), user.id);
    res.json({ exchangeAccount: account });
  });

  router.patch(
    '/:id',
    requireJsonBody,
    validateBody(updateExchangeAccountSchema),
    async (req, res) => {
      const user = currentUser(req);
      const account = await service.update(
        idParam(req),
        req.body as UpdateExchangeAccountInput,
        user.id,
        metaOf(req),
      );
      res.json({ exchangeAccount: account });
    },
  );

  router.delete('/:id', async (req, res) => {
    const user = currentUser(req);
    await service.remove(idParam(req), user.id, metaOf(req));
    res.status(204).end();
  });

  return router;
};
