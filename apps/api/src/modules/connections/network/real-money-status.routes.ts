import { Router, type RequestHandler } from 'express';
import type { ExchangeId } from '@app/shared';

export interface RealMoneyStatusRouterDependencies {
  /** The exchanges open for real money right now (`realMoneyExchanges`), read at each request: a switch of the server is never cached here. */
  readonly openExchanges: () => ExchangeId[];
  /** A signed-in person with a verified address who has accepted the documents in force (`app.ts` passes `requireProductAuth`). */
  readonly requireAuth: RequestHandler;
}

/**
 * Mounted at `/api/real-money`: on which exchanges the real market is open right now - the one fact a page needs to decide whether to offer
 * "real money" beside the play money. It reads only, answers the same to everyone, reaches no exchange and names no person: opening the real
 * exchange stays a switch of the server (`REAL_MONEY_OPEN`), and a person's two-factor, password and code are proved by the request that uses it,
 * never by this one. Not cached by the browser (every API answer is `no-store`).
 */
export const createRealMoneyStatusRouter = ({
  openExchanges,
  requireAuth,
}: RealMoneyStatusRouterDependencies): Router => {
  const router = Router();
  router.use(requireAuth);

  router.get('/', (_req, res) => {
    res.json({ exchanges: openExchanges() });
  });

  return router;
};
