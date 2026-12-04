import { z } from 'zod';
import { ExchangeAdapterError, type ExchangeCredentials } from '../adapter.js';
import type { AccountTrades } from '../exchange-order.types.js';
import { hasAcceptableShape } from './binance-account.js';
import type { BinanceHttp } from './binance-http.js';
import { binanceId } from './binance-id.js';
import { bodyOfRead, readPublic, readSigned } from './binance-reads.js';
import { SYMBOL_SHAPE } from './binance-symbol-rules.js';

/** The two requests of one read give up after this, together. */
const READ_DEADLINE_MS = 10_000;

/** `myTrades` returns at most this many trades; a page of exactly this many may be only part of the trades of the window. */
export const TRADES_PAGE_LIMIT = 1000;

/**
 * How long before the send the window starts. The window is counted on Binance's own clock (we read it), so what is left to cover is the
 * time the request took to reach the exchange and the time its answer took to come back: a minute is far more than both.
 */
export const TRADES_BEFORE_SEND_MS = 60_000;

/** The longest window Binance takes between `startTime` and `endTime`: 24 hours, and the last millisecond is left out to stay under it. */
export const TRADES_WINDOW_MS = 24 * 60 * 60_000 - 1;

const serverTimeSchema = z.object({ serverTime: z.number().int().positive().safe() });

/** Only the fields we rely on. The order's number is read digit for digit (it may have 19), and a field that is missing or of the wrong type fails the read. */
const tradesSchema = z.array(
  z.object({
    symbol: z.string(),
    orderId: binanceId({ atLeast: 0n }),
    time: z.number().int().positive().safe(),
    isBuyer: z.boolean(),
  }),
);

export type BinanceTradesReader = (
  credentials: ExchangeCredentials,
  symbol: string,
  since: Date,
) => Promise<AccountTrades>;

/**
 * The trades of the account in one symbol from about a given moment (`GET /api/v3/myTrades`, signed, weight 20 without an order number;
 * docs/engine.md, ADR-9). The window is fixed on BINANCE'S clock: its time is read first, our `since` is moved by how far the two differ, and the
 * window starts a minute before it and ends at the exchange's now or a day after the start, whichever is first (Binance takes at most 24 hours
 * between the two; a request that was lost lands within seconds, so the day after the send is where its trade is). Both ends are always sent, a
 * documented combination whose answer is the oldest trades from the start.
 *
 * It reads and cannot have changed anything, so every failure is `ExchangeAdapterError` - "could not ask", never "no trades". A window that cannot
 * be made (a send in the exchange's future, a time that is not a time) is the same: it is refused before a trade is asked about.
 */
export const createBinanceTrades =
  ({
    http,
    now,
  }: {
    readonly http: BinanceHttp;
    readonly now: () => number;
  }): BinanceTradesReader =>
  async (credentials, symbol, since) => {
    if (!hasAcceptableShape(credentials)) throw new ExchangeAdapterError('invalid_credentials');
    if (!SYMBOL_SHAPE.test(symbol) || !Number.isFinite(since.getTime())) {
      throw new ExchangeAdapterError('unknown');
    }
    const signal = AbortSignal.timeout(READ_DEADLINE_MS);

    const time = serverTimeSchema.safeParse(
      bodyOfRead(await readPublic(http, '/api/v3/time', {}, signal)),
    );
    if (!time.success) throw new ExchangeAdapterError('unknown');
    const serverNow = time.data.serverTime;

    // Our clock and the exchange's differ: the moment of the send, in the exchange's own time.
    const startTime = since.getTime() + (serverNow - now()) - TRADES_BEFORE_SEND_MS;
    const endTime = Math.min(serverNow, startTime + TRADES_WINDOW_MS);
    if (!Number.isSafeInteger(startTime) || startTime <= 0 || startTime > endTime) {
      throw new ExchangeAdapterError('unknown');
    }

    const body = await readSigned(
      http,
      '/api/v3/myTrades',
      {
        symbol,
        startTime: String(startTime),
        endTime: String(endTime),
        limit: String(TRADES_PAGE_LIMIT),
      },
      credentials,
      signal,
    );
    const parsed = tradesSchema.safeParse(body);
    if (!parsed.success || parsed.data.some((trade) => trade.symbol !== symbol)) {
      throw new ExchangeAdapterError('unknown');
    }
    return {
      trades: parsed.data.map((trade) => ({
        exchangeOrderId: trade.orderId,
        side: trade.isBuyer ? 'buy' : 'sell',
      })),
      // A full page may be only the oldest of the trades of the window: it is never taken to be all of them.
      complete: parsed.data.length < TRADES_PAGE_LIMIT,
    };
  };
