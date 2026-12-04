import type { ExchangeId, ExchangeNetwork } from '@app/shared';
import type {
  AccountTrades,
  MarketBuyRequest,
  MarketSellRequest,
  PlacedOrder,
  SymbolRules,
} from './exchange-order.types.js';

/** Credentials as the user gave them. Only ever held in memory, never logged. */
export interface ExchangeCredentials {
  readonly apiKey: string;
  readonly apiSecret: string;
}

/**
 * What the permissions of a key say, for the adapter of a REAL market: `verified` only for a key that trades on the spot market, can do
 * nothing else, and is locked to an address; the other two name what is wrong, most serious first.
 */
export type ExchangeKeyScope = 'verified' | 'too_broad' | 'not_ip_restricted';

/** What we learn by asking the exchange about a key, before we ever trust it. */
export interface ExchangeKeyInfo {
  /**
   * The exchange's own stable id for the account the key belongs to (Binance: `uid`). This, not
   * anything the user typed, is what says two connections are the same sub-account. It must be
   * canonical - the same account always yields the same string (no leading zeros, no case
   * variants) - because a unique index compares it as text. At most 64 characters.
   */
  readonly accountId: string;
  readonly canTrade: boolean;
  readonly canWithdraw: boolean;
  /**
   * What the key's own permissions say. Set by the adapter of a real market, which reads them; absent for the testnet, which has no key
   * permissions to read. The connections code refuses a key of a real market that does not say `verified`: an adapter that leaves it out
   * has not checked, and a key that was not checked is not kept.
   */
  readonly keyScope?: ExchangeKeyScope;
}

/**
 * Why a call to the exchange failed, so the caller can react differently to each:
 * - `unreachable` - the exchange couldn't be reached at all. Worth retrying.
 * - `invalid_credentials` - the exchange understood the request and said no.
 * - `unknown` - anything else (malformed response, adapter bug).
 *
 * An adapter MAY throw a plain `Error` instead when it can't classify the
 * failure; callers treat that the same as `unknown`.
 */
export type ExchangeAdapterFailureReason = 'unreachable' | 'invalid_credentials' | 'unknown';

export class ExchangeAdapterError extends Error {
  readonly reason: ExchangeAdapterFailureReason;
  /** How long the exchange asked us to wait before asking again, when it said. */
  readonly retryAfterMs?: number;

  constructor(reason: ExchangeAdapterFailureReason, message?: string, retryAfterMs?: number) {
    super(message ?? `Exchange adapter failed: ${reason}`);
    this.name = 'ExchangeAdapterError';
    this.reason = reason;
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
  }
}

/**
 * The one capability the connections code needs: asking the exchange about a key. Narrow on purpose, so that code (and its test
 * doubles) does not depend on trading.
 *
 * Throws on any failure to reach or authenticate with the exchange - ideally
 * an `ExchangeAdapterError` with a `reason`, so the caller can decide how to
 * report that (e.g. "unreachable" deserves a retryable answer, not "your key
 * is wrong").
 */
export interface ExchangeKeyVerifier {
  readonly id: ExchangeId;
  /** The market this adapter talks to: one adapter, one network. The registry holds an exchange's testnet and its real market apart. */
  readonly network: ExchangeNetwork;
  verifyApiKey(credentials: ExchangeCredentials): Promise<ExchangeKeyInfo>;
}

/**
 * What the engine does on an exchange (docs/engine.md, ADR-4). Every amount is a decimal string. The reads (`getFreeBalance`,
 * `getSymbolRules`, `getOrderByClientId`, `getTradesSince`) throw `ExchangeAdapterError`: they cannot have created an order, so a failure is only
 * "could not ask". The two placements throw `ExchangeOrderError`, whose `outcomeUnknown` says whether the order may exist. An
 * adapter never retries a placement.
 */
export interface ExchangeTrader {
  /**
   * Asks the exchange whether it answers at all: one public request with no key. Resolves when it does and throws an `ExchangeAdapterError`
   * when it does not. It says nothing about trading: reads can answer while orders are refused (docs/engine.md, ADR-7).
   */
  checkAvailability(): Promise<void>;
  /** The free (not locked in an order) amount of an asset, `"0"` when the account holds none. */
  getFreeBalance(credentials: ExchangeCredentials, asset: string): Promise<string>;
  /** The rules of one symbol, or `null` when the exchange does not list it. No key is needed; an adapter may keep the answer for a few minutes. */
  getSymbolRules(symbol: string): Promise<SymbolRules | null>;
  /** Spends a quote amount at the market. */
  placeMarketBuy(credentials: ExchangeCredentials, request: MarketBuyRequest): Promise<PlacedOrder>;
  /** Sells a base quantity at the market. */
  placeMarketSell(
    credentials: ExchangeCredentials,
    request: MarketSellRequest,
  ): Promise<PlacedOrder>;
  /**
   * The order we sent with this id, or `null` when the exchange has none. The three answers - found, `null`, and an
   * `ExchangeAdapterError` for "could not ask" - are different facts. A found order says what happened. A `null` says the exchange has no
   * such order NOW; after a request that timed out it is not proof that none will appear (Binance says a timeout does not always mean the
   * request failed in the matching engine), so a caller that got an unknown outcome asks again after a pause longer than the order's
   * deadline before it sends anything. "Could not ask" says nothing about the order.
   */
  getOrderByClientId(
    credentials: ExchangeCredentials,
    symbol: string,
    clientOrderId: string,
  ): Promise<PlacedOrder | null>;
  /**
   * The account's trades of one symbol made from about `since` on (the time of a send): the question that follows "the exchange has no such
   * order" for an order whose answer was lost. An order the exchange cannot find by our id can still have traded - the lookup may lag or lose
   * it - so before such an order is ever sent again, the trades are read (docs/engine.md, ADR-9). The adapter reads the exchange's own clock and
   * starts a little before `since`, so two clocks that differ by a minute still show the trade, and it covers the day after it (the most a
   * window may be): a request that was lost lands within seconds. The answer is `complete` or says it is not. Like the other reads it throws
   * `ExchangeAdapterError`, which says nothing about the trades: never "none".
   */
  getTradesSince(
    credentials: ExchangeCredentials,
    symbol: string,
    since: Date,
  ): Promise<AccountTrades>;
}

/** One exchange's whole integration: it verifies keys and it trades. */
export interface ExchangeAdapter extends ExchangeKeyVerifier, ExchangeTrader {}

export interface ExchangeAdapterRegistry<T extends ExchangeKeyVerifier = ExchangeKeyVerifier> {
  /** `undefined` when no adapter has been wired up for that exchange on that network yet. Both are always named: there is no default market. */
  resolve(id: ExchangeId, network: ExchangeNetwork): T | undefined;
}

/**
 * Registers zero or more adapters - the ones a deployment has switched on (see
 * `configured-adapters.ts`). Every `resolve()` returns `undefined` for an exchange that has none on that network, so a bot of the real
 * market never meets the testnet's adapter and the reverse. A registry of whole adapters
 * is also a registry of verifiers, so the connections code asks for the narrow type and the worker for the whole one.
 */
export const createExchangeAdapterRegistry = <T extends ExchangeKeyVerifier>(
  adapters: readonly T[],
): ExchangeAdapterRegistry<T> => {
  const byMarket = new Map<string, T>();
  const keyOf = (id: ExchangeId, network: ExchangeNetwork): string => `${id}:${network}`;
  for (const adapter of adapters) {
    const key = keyOf(adapter.id, adapter.network);
    if (byMarket.has(key)) {
      throw new Error(
        `Two adapters were registered for the same exchange and network: ${adapter.id} ${adapter.network}`,
      );
    }
    byMarket.set(key, adapter);
  }

  return {
    resolve: (id, network) => byMarket.get(keyOf(id, network)),
  };
};
