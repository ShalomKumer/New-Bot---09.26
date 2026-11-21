import { Router, type RequestHandler } from 'express';
import type { Env } from '../../../platform/env.js';
import { NotFoundError } from '../../../platform/http/errors.js';
import { currentUser, idParam } from '../../../platform/http/request-helpers.js';
import { parseQuery, requireJsonBody, validateBody } from '../../../platform/http/validate.js';
import { OBJECT_ID_PATTERN } from '../../admin-users/admin-users.schemas.js';
import { authRateLimit as limiter } from '../../auth/middleware/rate-limit.js';
import { metaOf } from '../../auth/middleware/request-meta.js';
import {
  listThreadsQuerySchema,
  markReadBodySchema,
  personReplyBodySchema,
  type MarkReadBody,
  type PersonReplyBody,
} from './threads.schemas.js';
import type { ThreadsService } from './threads.service.js';

export interface ThreadsRouterDependencies {
  readonly env: Env;
  readonly service: ThreadsService;
  /**
   * Any signed-in account, as for writing the first message: an address not verified, or documents not accepted in their current
   * version, is no reason to be unable to read the support's answer (`docs/admin.md`, "The conversation").
   */
  readonly requireAuth: RequestHandler;
}

/** The id of the conversation in the path; one that is not an id the database makes is a conversation that is not there. */
const threadIdOf = (req: Parameters<typeof idParam>[0]): string => {
  const id = idParam(req);
  if (!OBJECT_ID_PATTERN.test(id)) throw new NotFoundError();
  return id;
};

/**
 * Mounted at `/api/contact/me/threads`: the person's own conversations with the support. Each one is found by its id AND its owner,
 * so another account's is "not found" exactly like one that does not exist. Every answer carries what the person and the support
 * wrote, so none is kept by any cache (S9).
 */
export const createThreadsRouter = ({
  env,
  service,
  requireAuth,
}: ThreadsRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', async (req, res) => {
    const query = parseQuery(listThreadsQuerySchema, req.query);
    res.json(await service.list(currentUser(req).id, query));
  });

  // Before `/:id`: the word is not an id.
  router.get('/new-count', async (req, res) => {
    res.json({ count: await service.newCount(currentUser(req).id) });
  });

  router.get('/:id', async (req, res) => {
    res.json(await service.one(currentUser(req).id, threadIdOf(req)));
  });

  router.post(
    '/:id/replies',
    limiter(env, 20, 10),
    requireJsonBody,
    validateBody(personReplyBodySchema),
    async (req, res) => {
      const id = threadIdOf(req);
      const { text } = req.body as PersonReplyBody;
      res.status(201).json(await service.reply(currentUser(req).id, id, text, metaOf(req)));
    },
  );

  router.post(
    '/:id/read',
    limiter(env, 120, 10),
    requireJsonBody,
    validateBody(markReadBodySchema),
    async (req, res) => {
      const { lastAt } = req.body as MarkReadBody;
      await service.markRead(currentUser(req).id, threadIdOf(req), new Date(lastAt));
      res.json({ read: true });
    },
  );

  return router;
};
