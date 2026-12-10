import { Router, type RequestHandler } from 'express';
import { NotFoundError } from '../../platform/http/errors.js';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { parseQuery, requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { OBJECT_ID_PATTERN } from '../admin-users/admin-users.schemas.js';
import { requireRole } from '../auth/middleware/auth.middleware.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import {
  listMessagesQuerySchema,
  markHandledBodySchema,
  supportReplyBodySchema,
  type SupportReplyBody,
} from './admin-messages.schemas.js';
import type { AdminMessagesService } from './admin-messages.service.js';
import type { AdminThreadService } from './admin-thread.service.js';

export interface AdminMessagesRouterDependencies {
  readonly service: AdminMessagesService;
  /** One message with its conversation, the support's reply, and the count of what waits. */
  readonly threads: AdminThreadService;
  readonly requireAuth: RequestHandler;
  /** The one budget of the operator's looks (`admin-looks/look-limit.ts`), shared by every window on people. */
  readonly lookLimit: RequestHandler;
}

/** The id in the path; one that is not an id the database makes is a message that is not there, not a malformed request. */
const messageIdOf = (req: Parameters<typeof idParam>[0]): string => {
  const id = idParam(req);
  if (!OBJECT_ID_PATTERN.test(id)) throw new NotFoundError();
  return id;
};

/**
 * Mounted at `/api/admin/messages`: the operator's inbox. An admin without two-factor is refused by
 * `requireRole`, and every answer carries what strangers wrote, so none is kept by any cache. The two writes
 * are the support's reply in a conversation and marking a message handled; nothing here changes a person. The shared budget of the
 * looks is on the two reads of what people wrote (the list and one conversation), per route and not for the whole router: the count
 * of what waits (`/waiting`) is asked by the bar on every navigation, names nobody and is not a look, and the two writes are the
 * support's own work, each of them after a look that was counted.
 */
export const createAdminMessagesRouter = ({
  service,
  threads,
  requireAuth,
  lookLimit,
}: AdminMessagesRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', lookLimit, async (req, res) => {
    const query = parseQuery(listMessagesQuerySchema, req.query);
    res.json(await service.list(currentUser(req).id, query, metaOf(req)));
  });

  // Before `/:id`: the word is not an id. A count of what waits names nobody, so it is not a look at anyone and is not recorded.
  router.get('/waiting', async (_req, res) => {
    res.json({ count: await threads.waitingCount() });
  });

  router.get('/:id', lookLimit, async (req, res) => {
    res.json(await threads.thread(currentUser(req).id, messageIdOf(req), metaOf(req)));
  });

  router.post(
    '/:id/replies',
    requireJsonBody,
    validateBody(supportReplyBodySchema),
    async (req, res) => {
      const id = messageIdOf(req);
      const { text } = req.body as SupportReplyBody;
      res.status(201).json(await threads.reply(currentUser(req).id, id, text, metaOf(req)));
    },
  );

  router.post(
    '/:id/handled',
    requireJsonBody,
    validateBody(markHandledBodySchema),
    async (req, res) => {
      res.json(await service.markHandled(currentUser(req).id, messageIdOf(req), metaOf(req)));
    },
  );

  return router;
};
