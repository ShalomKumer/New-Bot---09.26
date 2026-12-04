import type { FailureKind, OrderSide } from '@app/shared';

/**
 * What an exchange tells us about trading one symbol, in the units the engine uses (docs/engine.md, ADR-4). Every amount is a
 * decimal string. The base and quote assets are read from the exchange's reply, never cut out of the symbol's text.
 */
export interface SymbolRules {
  readonly symbol: string;
  /** The coin bought and sold (ADA in ADAUSDT). */
  readonly baseAsset: string;
  /** The coin it is priced in and paid with (USDT). */
  readonly quoteAsset: string;
  /** Whether the exchange lets the symbol trade now. */
  readonly tradable: boolean;
  /** Whether a market buy may name the amount to spend. */
  readonly marketBuyByQuoteAllowed: boolean;
  /** The most decimals a quote amount may have. */
  readonly quoteDecimals: number;
  /** A market sell's quantity must be a multiple of this (always above zero: the market's own step, or the lot step when it has none). */
  readonly marketSellStep: string;
  /** The least a market sell may sell. */
  readonly marketSellMinQuantity: string;
  /** The most one market sell may sell (the smaller of the maximums the exchange sets), or `null` when it sets none. */
  readonly marketSellMaxQuantity: string | null;
  /** The least value (quantity times price) a market order may have; "0" when the exchange asks for none on market orders. */
  readonly minQuoteAmount: string;
}

/** How far an order got on the exchange. `closed` is an order that ended without filling completely; `executedQuantity` says how much did. */
export type ExchangeOrderState = 'open' | 'partially_filled' | 'filled' | 'closed';

/** What the exchange took for the trade, in one asset. */
export interface OrderCommission {
  readonly asset: string;
  readonly amount: string;
}

/**
 * An order as the exchange reports it, in our words: amounts as decimal strings, nothing of the exchange's own text. A buy whose commission is
 * taken in the base asset leaves the account holding LESS than `executedQuantity` of it: size a sell from the balance (`getFreeBalance`), not from this.
 */
export interface PlacedOrder {
  readonly exchangeOrderId: string;
  readonly clientOrderId: string;
  readonly symbol: string;
  readonly side: OrderSide;
  readonly state: ExchangeOrderState;
  /** Base quantity filled. */
  readonly executedQuantity: string;
  /** Quote amount paid or received for it. */
  readonly executedQuoteAmount: string;
  /** Quote paid per unit of base, cut at 8 decimals; null when nothing was filled. */
  readonly averagePrice: string | null;
  /** The commission of each asset it was taken in, summed. */
  readonly commissions: readonly OrderCommission[];
}

/**
 * One trade of the account, as far as the engine needs it: which order of the exchange it belongs to, and which way it went. Nothing else is
 * kept - not the price, the quantity or the time - so a trade can never reach a record or a log by accident (docs/engine.md, ADR-9).
 */
export interface AccountTrade {
  /** The exchange's own id of the order the trade belongs to, as a decimal string (an id may have 19 digits: never a number). */
  readonly exchangeOrderId: string;
  readonly side: OrderSide;
}

/** What the exchange says about the account's trades of one symbol from a moment on. */
export interface AccountTrades {
  readonly trades: readonly AccountTrade[];
  /**
   * False when the answer may be only part of the trades of that time (a full page): a caller that cannot rule a trade out treats the
   * answer as having one. The adapter never cuts a list down in silence.
   */
  readonly complete: boolean;
}

/** Spend `quoteAmount` of the quote asset at the market. The amount is already floored to the symbol's quote decimals. */
export interface MarketBuyRequest {
  readonly symbol: string;
  readonly clientOrderId: string;
  readonly quoteAmount: string;
}

/** Sell `quantity` of the base asset at the market. The quantity is already floored to the symbol's step. */
export interface MarketSellRequest {
  readonly symbol: string;
  readonly clientOrderId: string;
  readonly quantity: string;
}

/**
 * A failed order call. `kind` is ours (the shared `FailureKind`, which drives whether to retry); the exchange's own text is never
 * kept. `outcomeUnknown` is true whenever the request may have reached the exchange - a timeout, a dropped connection, a 5xx, a
 * reply that cannot be read - so the order may exist: the caller must ask the exchange by our id before it does anything else,
 * and never send the order again blind. False means the exchange refused the request and no order exists.
 */
export class ExchangeOrderError extends Error {
  readonly kind: FailureKind;
  readonly outcomeUnknown: boolean;
  /** How long the exchange asked us to wait before asking again, when it said. */
  readonly retryAfterMs?: number;

  constructor(kind: FailureKind, outcomeUnknown: boolean, retryAfterMs?: number) {
    super(`Exchange order failed: ${kind}${outcomeUnknown ? ' (outcome unknown)' : ''}`);
    this.name = 'ExchangeOrderError';
    this.kind = kind;
    this.outcomeUnknown = outcomeUnknown;
    if (retryAfterMs !== undefined) this.retryAfterMs = retryAfterMs;
  }
}
