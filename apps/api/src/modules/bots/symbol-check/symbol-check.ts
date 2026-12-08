import type { ExchangeId } from '@app/shared';
import { ExchangeAdapterError, type ExchangeAdapter } from '../../../exchanges/adapter.js';
import type { SymbolRules } from '../../../exchanges/exchange-order.types.js';
import { exchangeNotAnswering } from '../../exchange-health/exchange-health.errors.js';
import { symbolNotListed } from './symbol-check.errors.js';

/** What the check needs of one market of an exchange: which one it is, and the rules of a pair (a public read, with no key). */
export type SymbolMarket = Pick<ExchangeAdapter, 'id' | 'network' | 'getSymbolRules'>;

/** Resolves when the pair can be traded, and throws otherwise. */
export type CheckSymbol = (symbol: string, exchanges: readonly ExchangeId[]) => Promise<void>;

/** Whether the engine could trade a pair with these rules: the same conditions as `sizeOrder` asks of a buy. */
const canBeTraded = (rules: SymbolRules | null): boolean =>
  rules !== null && rules.tradable && rules.marketBuyByQuoteAllowed;

/**
 * Asks every switched-on market of the strategy's exchanges about the pair (docs/bots-connections.md). All of them must trade it: a
 * pair that only the testnet lists would leave the real market's bots silent. A definite "no" is `SYMBOL_NOT_LISTED`; a market that
 * cannot be asked - or no market to ask at all - is `EXCHANGE_NOT_ANSWERING`, so nothing is ever saved on a guess.
 */
export const createSymbolCheck =
  (markets: readonly SymbolMarket[]): CheckSymbol =>
  async (symbol, exchanges) => {
    const asked = markets.filter((market) => exchanges.includes(market.id));
    if (asked.length === 0) throw exchangeNotAnswering();

    const answers = await Promise.allSettled(
      asked.map(async (market) => market.getSymbolRules(symbol)),
    );
    if (answers.some((answer) => answer.status === 'fulfilled' && !canBeTraded(answer.value))) {
      throw symbolNotListed();
    }
    for (const answer of answers) {
      if (answer.status === 'fulfilled') continue;
      // A failure that is not the exchange's is our own bug: it goes on as it is, to the one error handler.
      throw answer.reason instanceof ExchangeAdapterError ? exchangeNotAnswering() : answer.reason;
    }
  };
