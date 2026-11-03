import { Router, type RequestHandler } from 'express';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import {
  changeConnectionStatusSchema,
  checkConnectionAccountSchema,
  createConnectionSchema,
  renameConnectionAccountSchema,
  replaceConnectionKeySchema,
  switchConnectionAccountSchema,
  type ChangeConnectionStatusInput,
  type CheckConnectionAccountInput,
  type CreateConnectionInput,
  type RenameConnectionAccountInput,
  type ReplaceConnectionKeyInput,
  type SwitchConnectionAccountInput,
} from './connection.schemas.js';
import type { ConnectionService } from './connection.service.js';

export interface ConnectionRouterDependencies {
  readonly service: ConnectionService;
  readonly requireAuth: RequestHandler;
  /**
   * The gate for what STARTS a bot or changes where it trades - the documents accepted in their
   * current versions. Seeing a bot, renaming it, pausing it and deleting it stay open to an account
   * that has not accepted: whoever declines new terms must still be able to stop what runs for them.
   */
  readonly requireLegal: RequestHandler;
}

/**
 * Mounted at `/api/connections`. Every route is scoped to the caller's own connections.
 *
 * Open without the legal documents: list, get, rename the account, pause, delete.
 * Closed: start, resume, check/move to another account, replace the key (`docs/legal.md`).
 */
export const createConnectionsRouter = ({
  service,
  requireAuth,
  requireLegal,
}: ConnectionRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  // Only turning a bot ON needs the documents; pausing it never does.
  const resumeNeedsLegal: RequestHandler = (req, res, next) => {
    if ((req.body as ChangeConnectionStatusInput).status === 'active') requireLegal(req, res, next);
    else next();
  };

  router.post(
    '/',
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

  router.patch(
    '/:id/account',
    requireJsonBody,
    validateBody(renameConnectionAccountSchema),
    async (req, res) => {
      const user = currentUser(req);
      const connection = await service.renameAccount(
        idParam(req),
        req.body as RenameConnectionAccountInput,
        user.id,
        metaOf(req),
      );
      res.json({ connection });
    },
  );

  router.put(
    '/:id/account/key',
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

  router.delete('/:id', async (req, res) => {
    const user = currentUser(req);
    await service.remove(idParam(req), user.id, metaOf(req));
    res.status(204).end();
  });

  return router;
};
