import {
  ExchangeAdapterError,
  type ExchangeCredentials,
  type ExchangeTrader,
} from '../../../exchanges/adapter.js';
import { isDecimalString } from '../../../platform/money/decimal.js';

/**
 * What asking the exchange for a bot's balance came to:
 * - `read`: the free amount of the coin the bot buys with, as a decimal string (`"0"` for an account that holds none);
 * - `unclear`: nothing was learned. `unreachable` tells an exchange that did not answer (it is told to its market, and `retryAfterMs` is how long
 *   it asked us to leave it alone) from an answer we cannot use (the symbol is not listed, the key was refused, a reply that is not an amount).
 */
export type BalanceRead =
  | { readonly kind: 'read'; readonly asset: string; readonly free: string }
  | {
      readonly kind: 'unclear';
      readonly unreachable: boolean;
      readonly retryAfterMs?: number | undefined;
    };

/**
 * Reads the free balance of the coin a bot buys with: the quote coin of its strategy's symbol, which the exchange itself names (so the coin is
 * never guessed from the symbol's letters). Two reads, neither of which can place an order. It stops no bot - a refused key is the account
 * monitor's to judge - and nothing it returns carries the key, the secret or the exchange's own text.
 */
export const readBotBalance = async ({
  adapter,
  credentials,
  symbol,
}: {
  adapter: Pick<ExchangeTrader, 'getSymbolRules' | 'getFreeBalance'>;
  credentials: ExchangeCredentials;
  symbol: string;
}): Promise<BalanceRead> => {
  try {
    const rules = await adapter.getSymbolRules(symbol);
    if (rules === null) return { kind: 'unclear', unreachable: false };
    const free = await adapter.getFreeBalance(credentials, rules.quoteAsset);
    // An amount that is not a plain decimal is not a reading: it is never stored as one.
    if (!isDecimalString(free)) return { kind: 'unclear', unreachable: false };
    return { kind: 'read', asset: rules.quoteAsset, free };
  } catch (error) {
    if (!(error instanceof ExchangeAdapterError)) return { kind: 'unclear', unreachable: false };
    return {
      kind: 'unclear',
      unreachable: error.reason === 'unreachable',
      retryAfterMs: error.retryAfterMs,
    };
  }
};
