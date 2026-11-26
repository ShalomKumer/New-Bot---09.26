import { Router, type RequestHandler } from 'express';
import { currentUser } from '../../platform/http/request-helpers.js';
import type { ListOwnOutages } from './use-cases/list-own-outages.js';

export interface ExchangeStatusRouterDependencies {
  readonly listOwnOutages: ListOwnOutages;
  /** A signed-in person with a verified address. NOT the gate of the documents: see below. */
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/exchange-status`: which exchange of the caller's own bots is not working, since when, and which of their orders wait for it
 * (docs/engine.md, ADR-7). It reads only: it is the caller's own, it reaches no exchange, and the server's global limit holds it. Open to an
 * account that has not accepted the newest documents, like the orders that wait for their owner: it is why they wait.
 */
export const createExchangeStatusRouter = ({
  listOwnOutages,
  requireAuth,
}: ExchangeStatusRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res) => {
    res.json({ outages: await listOwnOutages(currentUser(req).id) });
  });

  return router;
};
