import type {
  BotAssetAmount,
  BotNumbers,
  BotQuoteResult,
  ExchangeNetwork,
  HomeTotals,
  NetworkTotals,
} from '@app/shared';
import { addDecimal, addSignedDecimal } from '../../platform/money/decimal.js';
import { addTradeCounts, NO_TRADES } from './trade-counts.js';

const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Adds amounts of the same coin together, and never amounts of different coins. */
const sumByAsset = (lists: readonly (readonly BotAssetAmount[])[]): BotAssetAmount[] => {
  const sums = new Map<string, string>();
  for (const list of lists) {
    for (const { asset, amount } of list)
      sums.set(asset, addDecimal(sums.get(asset) ?? '0', amount));
  }
  return [...sums.entries()]
    .sort(([a], [b]) => byName(a, b))
    .map(([asset, amount]) => ({ asset, amount }));
};

/** Adds the results of the same quote coin together: a result in one coin is never added to a result in another. */
const sumResults = (lists: readonly (readonly BotQuoteResult[])[]): BotQuoteResult[] => {
  const sums = new Map<string, { result: string; sells: number }>();
  for (const list of lists) {
    for (const entry of list) {
      const so = sums.get(entry.quoteAsset) ?? { result: '0', sells: 0 };
      sums.set(entry.quoteAsset, {
        result:
          entry.closedResult === null ? so.result : addSignedDecimal(so.result, entry.closedResult),
        sells: so.sells + entry.closedSells,
      });
    }
  }
  return [...sums.entries()]
    .sort(([a], [b]) => byName(a, b))
    .map(([quoteAsset, { result, sells }]) => ({
      quoteAsset,
      closedResult: sells === 0 ? null : result,
      closedSells: sells,
    }));
};

/**
 * The totals of a person's bots for the home page (docs/engine.md, ADR-12): one block for each network a bot is on NOW, and inside it one
 * result for each quote coin. The testnet and the real market are never added, nor are two coins. A bot's open position is not in a total.
 */
export const totalsOf = (bots: readonly BotNumbers[]): HomeTotals => {
  const networks = [...new Set<ExchangeNetwork>(bots.map((bot) => bot.network))].sort(byName);
  const blocks: NetworkTotals[] = networks.map((network) => {
    const here = bots.filter((bot) => bot.network === network);
    return {
      network,
      bots: here.length,
      trades: here.reduce((sum, bot) => addTradeCounts(sum, bot.trades), NO_TRADES),
      results: sumResults(here.map((bot) => bot.results)),
      beyondRecorded: sumByAsset(here.map((bot) => bot.beyondRecorded)),
      commissionsLeftOut: sumByAsset(here.map((bot) => bot.commissionsLeftOut)),
      ordersLeftOut: here.reduce((sum, bot) => sum + bot.ordersLeftOut, 0),
    };
  });
  return { networks: blocks };
};
