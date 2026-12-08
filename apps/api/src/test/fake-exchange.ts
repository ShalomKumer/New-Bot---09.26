import type { ExchangeNetwork, FailureKind, OrderSide } from '@app/shared';
import {
  ExchangeAdapterError,
  type ExchangeAdapter,
  type ExchangeAdapterFailureReason,
  type ExchangeCredentials,
  type ExchangeKeyInfo,
} from '../exchanges/adapter.js';
import {
  ExchangeOrderError,
  type AccountTrade,
  type PlacedOrder,
  type SymbolRules,
} from '../exchanges/exchange-order.types.js';

/**
 * What the fake exchange does with the next order it is given (a script, one entry per placement call; the default is `fill`):
 * - `fill`: it trades at price 1, and answers with the order;
 * - `closed`: the exchange closes the order with `executedQuantity` filled;
 * - `open`: the order is placed and is still open;
 * - `refuse`: it refuses, and no order exists (the failure says so: the outcome is not unknown);
 * - `reply_lost`: it PLACES the order and the reply never arrives (outcome unknown);
 * - `never_placed`: the request fails in a way that leaves the outcome unknown, and nothing was placed;
 * - `hidden`: it places the order, the reply is lost, and reads do not see it until `reveal()` (a delay in the exchange);
 * - `plain_error`: a failure we cannot classify, whose text carries a signed request (to prove nothing of it is logged).
 */
export type Behaviour =
  | { type: 'fill' }
  | { type: 'closed'; executedQuantity: string }
  | { type: 'open' }
  | { type: 'refuse'; kind: FailureKind }
  | { type: 'reply_lost' }
  | { type: 'never_placed' }
  | { type: 'hidden' }
  | { type: 'plain_error' };

/** One trade the exchange holds for the account: what a fill leaves behind, stamped with the test's clock. */
export interface HeldTrade extends AccountTrade {
  readonly symbol: string;
  readonly at: Date;
}

/** One call to the trades read, as the exchange saw it. */
export interface TradesRead {
  readonly symbol: string;
  readonly since: Date;
}

/** One call to a placement method, as the exchange saw it. */
export interface Placement {
  readonly side: OrderSide;
  readonly symbol: string;
  readonly clientOrderId: string;
  /** The quote amount of a buy, or the base quantity of a sell. */
  readonly amount: string;
  readonly credentials: ExchangeCredentials;
}

/** A BTCUSDT symbol with the usual filters. */
export const BTCUSDT_RULES: SymbolRules = {
  symbol: 'BTCUSDT',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  tradable: true,
  marketBuyByQuoteAllowed: true,
  quoteDecimals: 8,
  marketSellStep: '0.00001',
  marketSellMinQuantity: '0.00001',
  marketSellMaxQuantity: null,
  minQuoteAmount: '5',
};

/** A market's answer about a pair for a test whose subject is not the pair: it trades whatever it is asked about. */
export const tradesAnyPair = (): Promise<SymbolRules> => Promise.resolve(BTCUSDT_RULES);

/** A stand-in exchange with a memory: what it really holds, what each call asked of it, and ways to make it misbehave. */
export interface FakeExchange {
  readonly adapter: ExchangeAdapter;
  /** Free balances by asset. */
  readonly balances: Map<string, string>;
  /** Every placement CALL, including the ones that failed. */
  readonly placements: Placement[];
  /** The orders the exchange really holds, by our id. A call that failed may still have placed one. */
  readonly orders: Map<string, PlacedOrder>;
  /**
   * EVERY order the exchange accepted, in the order it accepted them - a second order with the same id is a second entry here (the map above would
   * overwrite the first). A test that says "one order" counts these.
   */
  readonly fills: PlacedOrder[];
  /** The behaviours of the next placements, consumed in order. */
  script: Behaviour[];
  /** The symbol's rules, or `null` for a symbol the exchange does not list. */
  rules: SymbolRules | null;
  /** When true, the question "do you have this order?" cannot be answered. */
  failReads: boolean;
  /** When true, a balance or a rules read cannot be answered. */
  failFacts: boolean;
  /**
   * The trades the account holds. EVERY fill leaves one - an order whose reply was lost or whose lookup is hidden too - stamped with the
   * test's clock; a test may add one of its own (a trade the owner made by hand) or take them away.
   */
  trades: HeldTrade[];
  /** When true, the question "what did the account trade?" cannot be answered (with the reason of `failureReason`). */
  failTrades: boolean;
  /** When true, the trades answer says it may be only part of them (a full page). */
  tradesIncomplete: boolean;
  /** Every call to the trades read, in order. */
  readonly tradeReads: TradesRead[];
  /** Why a failed read failed: by default the exchange is not answering. */
  failureReason: ExchangeAdapterFailureReason;
  /** When true, the exchange does not answer the question of whether it is there. */
  failPing: boolean;
  /** How many times it was asked whether it is there. */
  pings: number;
  /** The credentials every call was made with. */
  readonly seen: ExchangeCredentials[];
  /** The credentials of every question about a key (what the account monitor asks), in order. */
  readonly keyChecks: ExchangeCredentials[];
  /** What the next questions about a key answer, one entry each (an `Error` is thrown): when it is empty, `keyInfo` answers. */
  keyScript: (ExchangeKeyInfo | Error)[];
  /** The ordinary answer about a key: one that trades, cannot withdraw and belongs to `accountId`. */
  keyInfo: ExchangeKeyInfo;
  /** Makes every hidden order visible. */
  reveal(): void;
}

const subtract = (a: string, b: string): string => String(Number(a) - Number(b));
const add = (a: string, b: string): string => String(Number(a) + Number(b));

/**
 * The exchange of a test. Prices are 1, so a buy's quantity equals its amount; the amounts a test uses are whole numbers, which keeps the
 * fake's own arithmetic exact.
 */
export const createFakeExchange = (
  balances: Record<string, string> = { USDT: '100', BTC: '0' },
  /** The market this stand-in is the exchange of: the registry resolves it only for a bot and an order of that market. */
  network: ExchangeNetwork = 'testnet',
  /** The test's clock, which stamps the trades. */
  now: () => Date = () => new Date(),
): FakeExchange => {
  const hidden = new Set<string>();
  const fake: FakeExchange = {
    balances: new Map(Object.entries(balances)),
    placements: [],
    orders: new Map(),
    fills: [],
    script: [],
    rules: BTCUSDT_RULES,
    failReads: false,
    failFacts: false,
    trades: [],
    failTrades: false,
    tradesIncomplete: false,
    tradeReads: [],
    failureReason: 'unreachable',
    failPing: false,
    pings: 0,
    seen: [],
    keyChecks: [],
    keyScript: [],
    keyInfo: { accountId: 'fixture-uid', canTrade: true, canWithdraw: false },
    reveal: () => hidden.clear(),
    adapter: undefined as unknown as ExchangeAdapter,
  };

  const place = (
    side: OrderSide,
    credentials: ExchangeCredentials,
    request: { symbol: string; clientOrderId: string },
    amount: string,
  ): PlacedOrder => {
    fake.seen.push(credentials);
    fake.placements.push({
      side,
      symbol: request.symbol,
      clientOrderId: request.clientOrderId,
      amount,
      credentials,
    });
    const behaviour: Behaviour = fake.script.shift() ?? { type: 'fill' };

    if (behaviour.type === 'refuse') throw new ExchangeOrderError(behaviour.kind, false);
    if (behaviour.type === 'never_placed') throw new ExchangeOrderError('transient', true);
    if (behaviour.type === 'plain_error') {
      throw new Error(
        `request failed: https://testnet.example/api/v3/order?symbol=BTCUSDT&signature=SIGNED-SECRET&key=${credentials.apiKey}`,
      );
    }

    const executed = behaviour.type === 'closed' ? behaviour.executedQuantity : amount;
    const order: PlacedOrder = {
      exchangeOrderId: `ex-${String(fake.orders.size + 1)}`,
      clientOrderId: request.clientOrderId,
      symbol: request.symbol,
      side,
      state: behaviour.type === 'closed' ? 'closed' : behaviour.type === 'open' ? 'open' : 'filled',
      executedQuantity: behaviour.type === 'open' ? '0' : executed,
      executedQuoteAmount: behaviour.type === 'open' ? '0' : executed,
      averagePrice: behaviour.type === 'open' ? null : '1',
      commissions: [],
    };
    fake.orders.set(request.clientOrderId, order);
    fake.fills.push(order);
    if (Number(order.executedQuantity) > 0) {
      fake.trades.push({
        symbol: request.symbol,
        exchangeOrderId: order.exchangeOrderId,
        side,
        at: now(),
      });
    }
    if (order.state === 'filled' || order.state === 'closed') {
      const [spent, got] = side === 'buy' ? (['USDT', 'BTC'] as const) : (['BTC', 'USDT'] as const);
      fake.balances.set(spent, subtract(fake.balances.get(spent) ?? '0', order.executedQuantity));
      fake.balances.set(got, add(fake.balances.get(got) ?? '0', order.executedQuantity));
    }

    if (behaviour.type === 'reply_lost') throw new ExchangeOrderError('transient', true);
    if (behaviour.type === 'hidden') {
      hidden.add(request.clientOrderId);
      throw new ExchangeOrderError('transient', true);
    }
    return order;
  };

  (fake as { adapter: ExchangeAdapter }).adapter = {
    id: 'binance',
    network,
    verifyApiKey: (credentials) => {
      fake.keyChecks.push(credentials);
      const answer = fake.keyScript.shift() ?? fake.keyInfo;
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
    checkAvailability: () => {
      fake.pings += 1;
      return fake.failPing
        ? Promise.reject(new ExchangeAdapterError('unreachable'))
        : Promise.resolve();
    },
    getFreeBalance: (credentials, asset) => {
      fake.seen.push(credentials);
      if (fake.failFacts) return Promise.reject(new ExchangeAdapterError(fake.failureReason));
      return Promise.resolve(fake.balances.get(asset) ?? '0');
    },
    getSymbolRules: () => {
      if (fake.failFacts) return Promise.reject(new ExchangeAdapterError(fake.failureReason));
      return Promise.resolve(fake.rules);
    },
    placeMarketBuy: (credentials, request) => {
      try {
        return Promise.resolve(place('buy', credentials, request, request.quoteAmount));
      } catch (error) {
        return Promise.reject(error);
      }
    },
    placeMarketSell: (credentials, request) => {
      try {
        return Promise.resolve(place('sell', credentials, request, request.quantity));
      } catch (error) {
        return Promise.reject(error);
      }
    },
    getOrderByClientId: (credentials, _symbol, clientOrderId) => {
      fake.seen.push(credentials);
      if (fake.failReads) return Promise.reject(new ExchangeAdapterError(fake.failureReason));
      if (hidden.has(clientOrderId)) return Promise.resolve(null);
      return Promise.resolve(fake.orders.get(clientOrderId) ?? null);
    },
    getTradesSince: (credentials, symbol, since) => {
      fake.seen.push(credentials);
      fake.tradeReads.push({ symbol, since });
      if (fake.failTrades) return Promise.reject(new ExchangeAdapterError(fake.failureReason));
      return Promise.resolve({
        trades: fake.trades
          .filter((trade) => trade.symbol === symbol && trade.at.getTime() >= since.getTime())
          .map(({ exchangeOrderId, side }) => ({ exchangeOrderId, side })),
        complete: !fake.tradesIncomplete,
      });
    },
  };
  return fake;
};
