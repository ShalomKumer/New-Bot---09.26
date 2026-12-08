import { marketKey, type Market } from '../../../exchange-health/exchange-health.js';
import { ExchangeHealthModel } from '../../../exchange-health/exchange-health.model.js';
import { MARKET_DOWN_AFTER_MS } from '../../ops.constants.js';
import type { Problem } from '../problem.types.js';

/**
 * Exchanges that have not answered for a long while, as the engine's own state says it (docs/engine.md, ADR-7). Only the markets this
 * deployment has switched on: the state of one that was switched off is never asked about again, so it would stay `down` for ever.
 */
export const observeMarketsDown = async (
  now: Date,
  markets: readonly Market[],
): Promise<Problem[]> => {
  const switchedOn = new Set(markets.map(marketKey));
  const rows = await ExchangeHealthModel.find({
    state: 'down',
    downSince: { $lt: new Date(now.getTime() - MARKET_DOWN_AFTER_MS) },
  })
    .select('exchange network')
    .lean();
  return rows
    .map(({ exchange, network }) => ({ exchange, network }))
    .filter((market) => switchedOn.has(marketKey(market)))
    .map((market): Problem => ({ kind: 'market_down', ...market }));
};
