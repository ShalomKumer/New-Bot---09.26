import type { Logger } from '../../../platform/logger.js';
import {
  confirmTrading,
  reportOutage,
  type Market,
} from '../../exchange-health/exchange-health.js';

/** What a step of an order tells about its market. */
export interface MarketReporter {
  /** The exchange did not answer. True when this failure started a series or carried one on - and so counts against the order whose step it was. */
  failed(retryAfterMs?: number): Promise<boolean>;
  /** The exchange took an order, or refused it for the order's own sake: trading works. */
  traded(): Promise<void>;
}

/** The reporter of one market, for one step. */
export const createMarketReporter = ({
  market,
  logger,
  now,
}: {
  market: Market;
  logger: Logger;
  now: () => Date;
}): MarketReporter => ({
  failed: async (retryAfterMs) => {
    const report = await reportOutage({ market, retryAfterMs, now: now() });
    if (report.countsAgainstOrder) {
      logger.warn({ ...market, state: report.state }, 'An exchange is not answering');
    }
    return report.countsAgainstOrder;
  },
  traded: () => confirmTrading(market),
});
