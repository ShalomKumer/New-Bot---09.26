import { ExchangeHealthModel } from '../../../exchange-health/exchange-health.model.js';
import { MARKET_DOWN_AFTER_MS } from '../../ops.constants.js';
import type { Problem } from '../problem.types.js';

/** Exchanges that have not answered for a long while, as the engine's own state says it (docs/engine.md, ADR-7). */
export const observeMarketsDown = async (now: Date): Promise<Problem[]> => {
  const rows = await ExchangeHealthModel.find({
    state: 'down',
    downSince: { $lt: new Date(now.getTime() - MARKET_DOWN_AFTER_MS) },
  })
    .select('exchange network')
    .lean();
  return rows.map((row): Problem => ({
    kind: 'market_down',
    exchange: row.exchange,
    network: row.network,
  }));
};
