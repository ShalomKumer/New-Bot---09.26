import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { Env } from '../../platform/env.js';
import { currentUser, idParam } from '../../platform/http/request-helpers.js';
import { parseQuery, requireJsonBody, validateBody } from '../../platform/http/validate.js';
import { authRateLimit as limiter } from '../auth/middleware/rate-limit.js';
import { metaOf } from '../auth/middleware/request-meta.js';
import { lastProposalQuerySchema, listProposalsQuerySchema } from './proposal.schemas.js';
import type { ProposalService } from './proposal.types.js';

export interface ProposalRouterDependencies {
  readonly env: Env;
  readonly service: ProposalService;
  /** A signed-in person with a verified address. NOT the gate of the documents: see below. */
  readonly requireAuth: RequestHandler;
}

/** The two decisions carry no body. They still must be JSON and still refuse anything in it. */
const noBody = z.object({}).strict();

/**
 * Mounted at `/api/proposals`. Every route is scoped to the caller's own proposals (the owner is in every query; another's reads like a
 * missing one).
 *
 * All of it is open to an account that has not accepted the newest documents: an approval of a SELL is the way out of a position, and the
 * owner of an automatic bot keeps trading in the same case (decided 2026-11-23); skipping and seeing are always open. What the documents
 * close is turning a bot to AUTOMATIC (`connection.routes.ts`).
 */
export const createProposalsRouter = ({
  env,
  service,
  requireAuth,
}: ProposalRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const user = currentUser(req);
    const proposals = await service.list(user.id, parseQuery(listProposalsQuerySchema, req.query));
    res.json({ proposals });
  });

  // What became of the bot's last decision: the page that shows an approval says what happened to its order.
  router.get('/last', async (req, res) => {
    const proposal = await service.last(
      currentUser(req).id,
      parseQuery(lastProposalQuerySchema, req.query),
    );
    res.json({ proposal });
  });

  router.post(
    '/:id/approve',
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(noBody),
    async (req, res) => {
      const proposal = await service.approve(idParam(req), currentUser(req).id, metaOf(req));
      res.json({ proposal });
    },
  );

  router.post(
    '/:id/skip',
    limiter(env, 30, 15),
    requireJsonBody,
    validateBody(noBody),
    async (req, res) => {
      const proposal = await service.skip(idParam(req), currentUser(req).id, metaOf(req));
      res.json({ proposal });
    },
  );

  return router;
};
