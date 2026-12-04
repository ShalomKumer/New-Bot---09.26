import type { ExchangeNetwork } from '@app/shared';
import type { ExchangeAdapter } from '../adapter.js';
import { freeBalance, verifyKey, verifyRealKey } from './binance-account.js';
import { checkAvailability } from './binance-availability.js';
import { createBinanceHttp } from './binance-http.js';
import { createBinanceOrders } from './binance-orders.js';
import { createSymbolRulesReader } from './binance-symbol-rules.js';
import { createBinanceTrades } from './binance-trades.js';

export { BINANCE_TESTNET_BASE_URL } from './binance-http.js';

export interface BinanceAdapterDependencies {
  /** The market this adapter is the exchange of. The testnet when not named; the one that is named is the one whose host is reached. */
  readonly network?: ExchangeNetwork;
  /** Injected so tests can stand in for Binance. */
  readonly fetchImpl?: typeof fetch;
  /** Injected so tests control the clock. */
  readonly now?: () => number;
}

/**
 * The Binance Spot adapter (testnet): it checks a key (`GET /api/v3/account`, signed) and it trades - a balance, the rules of a symbol,
 * a market buy or sell and an order read by our id. It only puts the pieces together; each is in its own file: the HTTP and the one
 * clock retry (`binance-http.ts`), the reading of Binance's errors (`binance-errors.ts`), the account (`binance-account.ts`), the
 * symbol rules (`binance-symbol-rules.ts`), the orders (`binance-orders.ts`, which never retries a placement) and the account's trades
 * (`binance-trades.ts`, the read that follows "no such order" after a lost answer).
 *
 * Errors carry only a static classification. Nothing from the request (key, signature) or from
 * Binance's reply text is ever put on an error, so nothing here can leak into a log.
 */
export const createBinanceAdapter = ({
  network = 'testnet',
  fetchImpl = fetch,
  now = Date.now,
}: BinanceAdapterDependencies = {}): ExchangeAdapter => {
  const http = createBinanceHttp({ network, fetchImpl, now });
  const orders = createBinanceOrders(http);

  return {
    id: 'binance',
    network,
    // The testnet has no key permissions to read (and reports the account's withdrawal flag as true for every account); the real exchange has,
    // and a key of it is checked by what the KEY may do.
    verifyApiKey: (credentials) =>
      network === 'mainnet' ? verifyRealKey(http, credentials) : verifyKey(http, credentials),
    checkAvailability: () => checkAvailability(http),
    getFreeBalance: (credentials, asset) => freeBalance(http, credentials, asset),
    getSymbolRules: createSymbolRulesReader({ http, now }),
    placeMarketBuy: orders.placeMarketBuy,
    placeMarketSell: orders.placeMarketSell,
    getOrderByClientId: orders.getOrderByClientId,
    getTradesSince: createBinanceTrades({ http, now }),
  };
};
