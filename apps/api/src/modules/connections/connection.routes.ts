import { Router, type RequestHandler } from 'express';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import type { Env } from '../../platform/env.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { authRateLimit as limiter, userRateLimit } from '../auth/middleware/rate-limit.js';
import {
  changeConnectionModeSchema,
  changeConnectionStatusSchema,
  checkConnectionAccountSchema,
  createConnectionSchema,
  replaceConnectionKeySchema,
  switchConnectionAccountSchema,
  type ChangeConnectionModeInput,
  type ChangeConnectionStatusInput,
  type CheckConnectionAccountInput,
  type CreateConnectionInput,
  type ReplaceConnectionKeyInput,
  type SwitchConnectionAccountInput,
} from './connection.schemas.js';
import type { ConnectionService } from './connection.service.js';

export interface ConnectionRouterDependencies {
  readonly env: Env;
  readonly service: ConnectionService;
  readonly requireAuth: RequestHandler;
  /**
   * The gate for what STARTS a bot or changes where it trades - the documents accepted in their
   * current versions. Seeing a bot, pausing it and deleting it stay open to an account
   * that has not accepted: whoever declines new terms must still be able to stop what runs for them.
   */
  readonly requireLegal: RequestHandler;
}

/**
 * Mounted at `/api/connections`. Every route is scoped to the caller's own connections.
 *
 * Open without the legal documents: list, get, pause, delete, and the change of a bot to MANUAL (the safe direction).
 * Closed: start, resume, check/move to another account, replace the key, and the change to AUTOMATIC (`docs/legal.md`).
 */
export const createConnectionsRouter = ({
  env,
  service,
  requireAuth,
  requireLegal,
}: ConnectionRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  // Every route that asks the exchange with a key shares one count per person (20 in 15 minutes): the site's request weight at the exchange is
  // everybody's, and a refusal there would hit every order too.
  const asksTheExchange = userRateLimit(env, 20, 15);

  // Only turning a bot ON needs the documents; pausing it never does.
  const resumeNeedsLegal: RequestHandler = (req, res, next) => {
    if ((req.body as ChangeConnectionStatusInput).status === 'active') requireLegal(req, res, next);
    else next();
  };

  // Only turning a bot to AUTOMATIC needs the documents; going back to manual never does.
  const autoNeedsLegal: RequestHandler = (req, res, next) => {
    if ((req.body as ChangeConnectionModeInput).mode === 'auto') requireLegal(req, res, next);
    else next();
  };

  router.post(
    '/',
    asksTheExchange,
    requireLegal,
    requireJsonBody,
    validateBody(createConnectionSchema),
    async (req, res) => {
      const user = currentUser(req);
      const connection = await service.create(
        req.body as CreateConnectionInput,
        user.id,
        metaOf(req),
      );
      res.status(201).json({ connection });
    },
  );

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

  router.put(
    '/:id/account/key',
    asksTheExchange,
    requireLegal,
    requireJsonBody,
    validateBody(replaceConnectionKeySchema),
    async (req, res) => {
      const user = currentUser(req);
      const connection = await service.replaceKey(
        idParam(req),
        req.body as ReplaceConnectionKeyInput,
        user.id,
        metaOf(req),
      );
      res.json({ connection });
    },
  );

  // Asks the exchange about a key for a new account and saves nothing: the screen before the
  // user confirms moving the bot. POST, because it makes a signed request to the exchange.
  router.post(
    '/:id/account/check',
    asksTheExchange,
    requireLegal,
    requireJsonBody,
    validateBody(checkConnectionAccountSchema),
    async (req, res) => {
      const user = currentUser(req);
      await service.checkAccount(
        idParam(req),
        req.body as CheckConnectionAccountInput,
        user.id,
        metaOf(req),
      );
      res.json({ verified: true });
    },
  );

  router.put(
    '/:id/account',
    asksTheExchange,
    requireLegal,
    requireJsonBody,
    validateBody(switchConnectionAccountSchema),
    async (req, res) => {
      const user = currentUser(req);
      const connection = await service.switchAccount(
        idParam(req),
        req.body as SwitchConnectionAccountInput,
        user.id,
        metaOf(req),
      );
      res.json({ connection });
    },
  );

  router.patch(
    '/:id/status',
    requireJsonBody,
    validateBody(changeConnectionStatusSchema),
    resumeNeedsLegal,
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

  // The change of how a bot trades. Validated first (the shape decides whether a password is needed), then the documents for automatic.
  router.put(
    '/:id/mode',
    limiter(env, 10, 15),
    requireJsonBody,
    validateBody(changeConnectionModeSchema),
    autoNeedsLegal,
    async (req, res) => {
      const user = currentUser(req);
      const connection = await service.changeMode(
        idParam(req),
        req.body as ChangeConnectionModeInput,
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
