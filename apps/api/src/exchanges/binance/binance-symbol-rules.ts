import { z } from 'zod';
import { ExchangeAdapterError } from '../adapter.js';
import type { SymbolRules } from '../exchange-order.types.js';
import {
  compareDecimal,
  floorToStep,
  isDecimalString,
  isZero,
  normalizeDecimal,
} from '../../platform/money/decimal.js';
import { INVALID_SYMBOL_CODE, errorCodeOf } from './binance-errors.js';
import { bodyOfRead, readPublic } from './binance-reads.js';
import type { BinanceHttp } from './binance-http.js';

/** The rules of a symbol change rarely; ten minutes is far inside that and keeps a worker from asking for each signal. */
export const SYMBOL_RULES_TTL_MS = 10 * 60 * 1000;
/** A symbol the exchange does not list is remembered for a minute: a flood of signals for one must not become a flood of questions. */
export const SYMBOL_NOT_LISTED_TTL_MS = 60 * 1000;
const RULES_DEADLINE_MS = 10_000;

/** A symbol as Binance names a pair: capital letters and digits. Anything else is not sent. */
export const SYMBOL_SHAPE = /^[A-Z0-9]{3,20}$/;

const decimalString = z.string().refine(isDecimalString, 'must be a plain decimal number');
const lotFilterSchema = z.object({
  minQty: decimalString,
  maxQty: decimalString,
  stepSize: decimalString,
});
const notionalFilterSchema = z.object({
  minNotional: decimalString,
  applyMinToMarket: z.boolean(),
});
const legacyMinNotionalFilterSchema = z.object({
  minNotional: decimalString,
  applyToMarket: z.boolean(),
});

const symbolSchema = z.object({
  symbol: z.string(),
  status: z.string(),
  // Assets are shown and stored, so they must be of Binance's shape.
  baseAsset: z.string().regex(/^[A-Z0-9]{1,20}$/),
  quoteAsset: z.string().regex(/^[A-Z0-9]{1,20}$/),
  quoteAssetPrecision: z.number().int().min(0).max(18),
  quoteOrderQtyMarketAllowed: z.boolean(),
  isSpotTradingAllowed: z.boolean().optional(),
  filters: z.array(z.object({ filterType: z.string() }).passthrough()),
});
const exchangeInfoSchema = z.object({ symbols: z.array(symbolSchema) });

type RawSymbol = z.infer<typeof symbolSchema>;

/** The filter of one type, parsed, or `undefined` when the symbol has none. A filter that is there but malformed fails the whole read. */
const filterOf = <T extends z.ZodTypeAny>(
  symbol: RawSymbol,
  type: string,
  schema: T,
): z.infer<T> | undefined => {
  const raw = symbol.filters.find((filter) => filter.filterType === type);
  if (raw === undefined) return undefined;
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ExchangeAdapterError('unknown');
  return parsed.data as z.infer<T>;
};

/** The greater of two decimal strings. */
const greater = (a: string, b: string): string => (compareDecimal(a, b) >= 0 ? a : b);
/** The smaller of two decimal strings. */
const smaller = (a: string, b: string): string => (compareDecimal(a, b) <= 0 ? a : b);

/**
 * Binance's filters of a symbol in the units of the engine. For a market sell, the step is `MARKET_LOT_SIZE`'s - or `LOT_SIZE`'s when
 * the market filter has none (a step of `0`, which is what the testnet answers for ADAUSDT and BTCUSDT) - and the quantity must
 * pass both minimums. The minimum value of an order counts for market orders only where the exchange says it does.
 */
const rulesOf = (symbol: RawSymbol): SymbolRules => {
  const lot = filterOf(symbol, 'LOT_SIZE', lotFilterSchema);
  // A symbol with no lot size has no step to sell by: we cannot trade it safely.
  if (lot === undefined || isZero(lot.stepSize)) throw new ExchangeAdapterError('unknown');
  const marketLot = filterOf(symbol, 'MARKET_LOT_SIZE', lotFilterSchema);
  const notional = filterOf(symbol, 'NOTIONAL', notionalFilterSchema);
  const legacy = filterOf(symbol, 'MIN_NOTIONAL', legacyMinNotionalFilterSchema);

  const marketHasStep = marketLot !== undefined && !isZero(marketLot.stepSize);
  // A market step that is not a multiple of the lot step would let a quantity floored to it fail the lot size: not safe to sell by.
  if (
    marketHasStep &&
    compareDecimal(floorToStep(marketLot.stepSize, lot.stepSize), marketLot.stepSize) !== 0
  ) {
    throw new ExchangeAdapterError('unknown');
  }
  // The most one market sell may sell: the smaller of the maximums that are set (a maximum of 0 is none).
  const maximums = [lot.maxQty, marketLot?.maxQty].filter(
    (value): value is string => value !== undefined && !isZero(value),
  );
  const minQuoteAmount =
    notional !== undefined
      ? notional.applyMinToMarket
        ? notional.minNotional
        : '0'
      : legacy !== undefined && legacy.applyToMarket
        ? legacy.minNotional
        : '0';

  return {
    symbol: symbol.symbol,
    baseAsset: symbol.baseAsset,
    quoteAsset: symbol.quoteAsset,
    tradable: symbol.status === 'TRADING' && symbol.isSpotTradingAllowed !== false,
    marketBuyByQuoteAllowed: symbol.quoteOrderQtyMarketAllowed,
    quoteDecimals: symbol.quoteAssetPrecision,
    marketSellStep: normalizeDecimal(marketHasStep ? marketLot.stepSize : lot.stepSize),
    marketSellMinQuantity: normalizeDecimal(
      marketLot === undefined ? lot.minQty : greater(marketLot.minQty, lot.minQty),
    ),
    marketSellMaxQuantity:
      maximums.length === 0 ? null : normalizeDecimal(maximums.reduce(smaller)),
    minQuoteAmount: normalizeDecimal(minQuoteAmount),
  };
};

/**
 * Reads the rules of a symbol from `exchangeInfo` (public). An answer is kept for ten minutes; "not listed" (`null`) for one, so a flood of
 * signals for an unlisted symbol is not a flood of questions; a failure is not kept. Two questions about the same symbol at the same
 * moment share one request.
 */
export const createSymbolRulesReader = ({
  http,
  now = Date.now,
}: {
  readonly http: BinanceHttp;
  readonly now?: () => number;
}): ((symbol: string) => Promise<SymbolRules | null>) => {
  const cache = new Map<string, { readonly rules: SymbolRules | null; readonly at: number }>();
  const inFlight = new Map<string, Promise<SymbolRules | null>>();

  const load = async (symbol: string): Promise<SymbolRules | null> => {
    const answer = await readPublic(
      http,
      '/api/v3/exchangeInfo',
      { symbol },
      AbortSignal.timeout(RULES_DEADLINE_MS),
    );
    // "Invalid symbol" is an answer, not a failure: the exchange does not list it.
    if (!answer.ok && errorCodeOf(answer) === INVALID_SYMBOL_CODE) return null;
    const info = exchangeInfoSchema.safeParse(bodyOfRead(answer));
    if (!info.success) throw new ExchangeAdapterError('unknown');

    const found = info.data.symbols.find((entry) => entry.symbol === symbol);
    return found === undefined ? null : rulesOf(found);
  };

  return async (symbol) => {
    if (!SYMBOL_SHAPE.test(symbol)) throw new ExchangeAdapterError('unknown');
    const cached = cache.get(symbol);
    if (cached !== undefined) {
      const ttl = cached.rules === null ? SYMBOL_NOT_LISTED_TTL_MS : SYMBOL_RULES_TTL_MS;
      if (now() - cached.at < ttl) return cached.rules;
    }
    const running = inFlight.get(symbol);
    if (running !== undefined) return running;

    const request = load(symbol)
      .then((rules) => {
        cache.set(symbol, { rules, at: now() });
        return rules;
      })
      .finally(() => {
        inFlight.delete(symbol);
      });
    inFlight.set(symbol, request);
    return request;
  };
};
