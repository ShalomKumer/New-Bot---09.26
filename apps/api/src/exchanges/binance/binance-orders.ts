import { z } from 'zod';
import type { OrderSide } from '@app/shared';
import { ExchangeAdapterError, type ExchangeCredentials } from '../adapter.js';
import {
  ExchangeOrderError,
  type ExchangeOrderState,
  type MarketBuyRequest,
  type MarketSellRequest,
  type OrderCommission,
  type PlacedOrder,
} from '../exchange-order.types.js';
import {
  addDecimal,
  compareDecimal,
  divideDecimal,
  isDecimalString,
  isZero,
  normalizeDecimal,
} from '../../platform/money/decimal.js';
import { hasAcceptableShape } from './binance-account.js';
import { UNKNOWN_ORDER_CODE, errorCodeOf, orderFailureOf } from './binance-errors.js';
import { ClockSyncError, type BinanceHttp, type QueryParams } from './binance-http.js';
import { binanceId } from './binance-id.js';
import { answerOfSigned, bodyOfRead } from './binance-reads.js';
import { SYMBOL_SHAPE } from './binance-symbol-rules.js';

/** An order id Binance takes: 1 to 36 letters, digits, dashes and underscores. */
export const BINANCE_CLIENT_ORDER_ID_SHAPE = /^[A-Za-z0-9_-]{1,36}$/;

/** One order request, clock retry included, gives up after this. A deadline that passes is "outcome unknown", never "try again". */
export const ORDER_DEADLINE_MS = 10_000;
const READ_DEADLINE_MS = 10_000;

/** `myTrades` returns at most this many trades; a full page may be only part of the order's trades. */
const MY_TRADES_LIMIT = 1000;

/** The average price keeps this many decimals. */
const PRICE_DECIMALS = 8;

const decimalString = z.string().refine(isDecimalString, 'must be a plain decimal number');
/** An asset as Binance names it. A value outside this shape is not trusted into our records, our logs or a person's screen. */
const assetSchema = z.string().regex(/^[A-Z0-9]{1,20}$/);
/** A fill, or a trade: how much was filled and what was taken for it. The quantities must add up to what the order executed. */
const commissionLineSchema = z.object({
  qty: decimalString,
  commission: decimalString,
  commissionAsset: assetSchema,
});

// Only the fields we rely on. A field that is missing or of the wrong type fails the order as unreadable, never guessed at.
const orderSchema = z.object({
  symbol: z.string(),
  orderId: binanceId({ atLeast: 0n }),
  clientOrderId: z.string(),
  executedQty: decimalString,
  cummulativeQuoteQty: decimalString,
  status: z.string(),
  side: z.enum(['BUY', 'SELL']),
  fills: z.array(commissionLineSchema).optional(),
});
type RawOrder = z.infer<typeof orderSchema>;

const tradesSchema = z.array(commissionLineSchema);

/** Binance's statuses in our words. `closed` is an order that ended without filling completely. */
const STATES: Readonly<Record<string, ExchangeOrderState>> = {
  NEW: 'open',
  PENDING_NEW: 'open',
  PENDING_CANCEL: 'open',
  PARTIALLY_FILLED: 'partially_filled',
  FILLED: 'filled',
  CANCELED: 'closed',
  EXPIRED: 'closed',
  EXPIRED_IN_MATCH: 'closed',
  REJECTED: 'closed',
};

const SIDES: Readonly<Record<'BUY' | 'SELL', OrderSide>> = { BUY: 'buy', SELL: 'sell' };

/** True when the quantities of the fills add up to what the order executed: a missing or short list would make the commissions wrong without a sign of it. */
const addUpTo = (executedQty: string, lines: readonly { readonly qty: string }[]): boolean =>
  compareDecimal(
    lines.reduce((sum, line) => addDecimal(sum, line.qty), '0'),
    executedQty,
  ) === 0;

/** The commission of each asset, summed in the order each first appears; a zero commission says nothing and is left out. */
const sumCommissions = (
  lines: readonly { readonly commission: string; readonly commissionAsset: string }[],
): OrderCommission[] => {
  const totals = new Map<string, string>();
  for (const line of lines) {
    totals.set(
      line.commissionAsset,
      addDecimal(totals.get(line.commissionAsset) ?? '0', line.commission),
    );
  }
  return [...totals.entries()]
    .filter(([, amount]) => !isZero(amount))
    .map(([asset, amount]) => ({ asset, amount }));
};

/** An order in our words, or `undefined` when Binance's status is one we do not know. */
const placedOrderOf = (
  order: RawOrder,
  commissionLines: readonly { readonly commission: string; readonly commissionAsset: string }[],
): PlacedOrder | undefined => {
  const state = STATES[order.status];
  if (state === undefined) return undefined;
  const executedQuantity = normalizeDecimal(order.executedQty);
  const executedQuoteAmount = normalizeDecimal(order.cummulativeQuoteQty);
  return {
    exchangeOrderId: order.orderId,
    clientOrderId: order.clientOrderId,
    symbol: order.symbol,
    side: SIDES[order.side],
    state,
    executedQuantity,
    executedQuoteAmount,
    averagePrice: isZero(executedQuantity)
      ? null
      : divideDecimal(executedQuoteAmount, executedQuantity, PRICE_DECIMALS),
    commissions: sumCommissions(commissionLines),
  };
};

/** The request is not something we would send: nothing was sent, so no order exists. */
const refuseRequest = (): never => {
  throw new ExchangeOrderError('unknown', false);
};

/** What both placements share: the symbol, our id and the credentials are of the right shape before anything is sent. */
const assertSendable = (
  credentials: ExchangeCredentials,
  request: { readonly symbol: string; readonly clientOrderId: string },
): void => {
  if (!hasAcceptableShape(credentials)) throw new ExchangeOrderError('invalid_credentials', false);
  if (!SYMBOL_SHAPE.test(request.symbol)) refuseRequest();
  if (!BINANCE_CLIENT_ORDER_ID_SHAPE.test(request.clientOrderId)) refuseRequest();
};

/** An amount that is a plain decimal above zero. */
const isPositiveAmount = (value: string): boolean =>
  isDecimalString(value) && compareDecimal(value, '0') > 0;

export interface BinanceOrderOperations {
  placeMarketBuy(credentials: ExchangeCredentials, request: MarketBuyRequest): Promise<PlacedOrder>;
  placeMarketSell(
    credentials: ExchangeCredentials,
    request: MarketSellRequest,
  ): Promise<PlacedOrder>;
  getOrderByClientId(
    credentials: ExchangeCredentials,
    symbol: string,
    clientOrderId: string,
  ): Promise<PlacedOrder | null>;
}

/**
 * The order side of the Binance adapter. A placement is ONE request, never retried here: the only retry in the adapter is the
 * clock one inside the HTTP helper, which Binance answers before it processes anything. Whatever else goes wrong after the request
 * may have left - the connection, the deadline, a 5xx, a reply that cannot be read - is `outcomeUnknown`: the order may exist, and
 * the caller asks by our id before it does anything else (docs/engine.md, ADR-4).
 */
export const createBinanceOrders = (http: BinanceHttp): BinanceOrderOperations => {
  const place = async (
    credentials: ExchangeCredentials,
    side: 'BUY' | 'SELL',
    request: { readonly symbol: string; readonly clientOrderId: string },
    amountParams: QueryParams,
  ): Promise<PlacedOrder> => {
    const params: QueryParams = {
      symbol: request.symbol,
      side,
      type: 'MARKET',
      ...amountParams,
      newClientOrderId: request.clientOrderId,
      // The reply carries the fills, so the order's price and commission are known without a second question.
      newOrderRespType: 'FULL',
    };
    const signal = AbortSignal.timeout(ORDER_DEADLINE_MS);

    let answer;
    try {
      answer = await http.signed('POST', '/api/v3/order', params, credentials, signal);
    } catch (error) {
      // Binance's clock could not be read after it refused our timestamp: the order was never processed.
      if (error instanceof ClockSyncError) throw new ExchangeOrderError('transient', false);
      // The request may have left and been acted on. TransportError, or anything unexpected: say so.
      throw new ExchangeOrderError('transient', true);
    }

    if (!answer.ok) {
      const failure = orderFailureOf(answer);
      throw new ExchangeOrderError(failure.kind, failure.outcomeUnknown, answer.retryAfterMs);
    }

    // A 200 we cannot read as the order we sent is not a failure to place: the order may well exist. That includes one whose fills are
    // missing or do not add up to what it executed: its commissions would be wrong, and the caller reads it by id instead.
    const parsed = orderSchema.safeParse(answer.body);
    if (
      !parsed.success ||
      (!isZero(parsed.data.executedQty) &&
        (parsed.data.fills === undefined ||
          !addUpTo(parsed.data.executedQty, parsed.data.fills))) ||
      parsed.data.clientOrderId !== request.clientOrderId ||
      parsed.data.symbol !== request.symbol ||
      parsed.data.side !== side
    ) {
      throw new ExchangeOrderError('unknown', true);
    }
    const placed = placedOrderOf(parsed.data, parsed.data.fills ?? []);
    if (placed === undefined) throw new ExchangeOrderError('unknown', true);
    return placed;
  };

  return {
    async placeMarketBuy(credentials, request) {
      assertSendable(credentials, request);
      if (!isPositiveAmount(request.quoteAmount)) refuseRequest();
      return place(credentials, 'BUY', request, { quoteOrderQty: request.quoteAmount });
    },

    async placeMarketSell(credentials, request) {
      assertSendable(credentials, request);
      if (!isPositiveAmount(request.quantity)) refuseRequest();
      return place(credentials, 'SELL', request, { quantity: request.quantity });
    },

    /**
     * Asks for the order by our id. Three answers: the order, `null` ("unknown order", `-2013`: the exchange has none), and an
     * `ExchangeAdapterError` for everything where we could not ask. A found order that filled anything also reads its trades, for
     * the commissions (`GET /api/v3/order` does not carry them).
     */
    async getOrderByClientId(credentials, symbol, clientOrderId) {
      if (!hasAcceptableShape(credentials)) throw new ExchangeAdapterError('invalid_credentials');
      if (!SYMBOL_SHAPE.test(symbol) || !BINANCE_CLIENT_ORDER_ID_SHAPE.test(clientOrderId)) {
        throw new ExchangeAdapterError('unknown');
      }
      const signal = AbortSignal.timeout(READ_DEADLINE_MS);

      const answer = await answerOfSigned(
        http,
        '/api/v3/order',
        { symbol, origClientOrderId: clientOrderId },
        credentials,
        signal,
      );
      if (!answer.ok && errorCodeOf(answer) === UNKNOWN_ORDER_CODE) return null;
      const parsed = orderSchema.safeParse(bodyOfRead(answer));
      if (!parsed.success || parsed.data.clientOrderId !== clientOrderId) {
        throw new ExchangeAdapterError('unknown');
      }

      let lines: readonly { readonly commission: string; readonly commissionAsset: string }[] = [];
      if (!isZero(parsed.data.executedQty)) {
        const tradesAnswer = await answerOfSigned(
          http,
          '/api/v3/myTrades',
          { symbol, orderId: parsed.data.orderId, limit: String(MY_TRADES_LIMIT) },
          credentials,
          signal,
        );
        const trades = tradesSchema.safeParse(bodyOfRead(tradesAnswer));
        // A full page may be only part of the trades, and trades that do not add up to the order's quantity would give wrong commissions.
        if (
          !trades.success ||
          trades.data.length >= MY_TRADES_LIMIT ||
          !addUpTo(parsed.data.executedQty, trades.data)
        ) {
          throw new ExchangeAdapterError('unknown');
        }
        lines = trades.data;
      }
      const placed = placedOrderOf(parsed.data, lines);
      if (placed === undefined) throw new ExchangeAdapterError('unknown');
      return placed;
    },
  };
};
