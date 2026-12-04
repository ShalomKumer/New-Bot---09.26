import { describe, expect, it } from 'vitest';
import { ExchangeAdapterError, type ExchangeAdapterFailureReason } from '../adapter.js';
import { createBinanceAdapter } from './binance-adapter.js';
import {
  API_KEY,
  API_SECRET,
  NOW,
  credentials,
  fakeBinance,
  jsonResponse,
  stalledResponse,
} from '../../test/binance-kit.js';
import { signQuery } from './sign.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** The moment of the send in these tests: twenty seconds ago. */
const SENT = new Date(NOW - 20_000);

/** What Binance answers to `GET /api/v3/time`. */
const clock = (serverTime = NOW) => jsonResponse({ serverTime });

/** One trade as `GET /api/v3/myTrades` writes it. */
const trade = (overrides: Record<string, unknown> = {}) => ({
  symbol: 'ADAUSDT',
  id: 28457,
  orderId: 100234,
  orderListId: -1,
  price: '0.45045045',
  qty: '22.20000000',
  quoteQty: '10.00000000',
  commission: '0.00100000',
  commissionAsset: 'BNB',
  time: NOW - 5_000,
  isBuyer: true,
  isMaker: false,
  isBestMatch: true,
  ...overrides,
});

const expectReadFailure = async (
  promise: Promise<unknown>,
  reason: ExchangeAdapterFailureReason,
): Promise<ExchangeAdapterError> => {
  const error: unknown = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ExchangeAdapterError);
  expect((error as ExchangeAdapterError).reason).toBe(reason);
  return error as ExchangeAdapterError;
};

describe('the trades read of the Binance adapter', () => {
  it('asks Binance for its time, then for the trades of the symbol in a window, signed', async () => {
    const { adapter, calls } = fakeBinance(clock(), jsonResponse([]));

    await adapter.getTradesSince(credentials, 'ADAUSDT', SENT);

    expect(calls).toHaveLength(2);
    expect(calls[0]!.url.pathname).toBe('/api/v3/time');
    expect(calls[0]!.url.search).toBe('');
    const call = calls[1]!;
    expect(call.init.method).toBe('GET');
    expect(call.url.origin).toBe('https://testnet.binance.vision');
    expect(call.url.pathname).toBe('/api/v3/myTrades');
    expect(call.init.headers).toEqual({ 'X-MBX-APIKEY': API_KEY });
    expect(call.init.redirect).toBe('error');
    // A minute before the send, up to the exchange's own time; the biggest page.
    const start = SENT.getTime() - MINUTE;
    const signed = `symbol=ADAUSDT&startTime=${start}&endTime=${NOW}&limit=1000&recvWindow=5000&timestamp=${NOW}`;
    expect(call.url.search.slice(1)).toBe(`${signed}&signature=${signQuery(signed, API_SECRET)}`);
  });

  it('says which order each trade belongs to and which way it went', async () => {
    const { adapter } = fakeBinance(
      clock(),
      jsonResponse([
        trade({ orderId: 100234, isBuyer: true }),
        trade({ id: 28458, orderId: 100235, isBuyer: false }),
      ]),
    );

    await expect(adapter.getTradesSince(credentials, 'ADAUSDT', SENT)).resolves.toEqual({
      trades: [
        { exchangeOrderId: '100234', side: 'buy' },
        { exchangeOrderId: '100235', side: 'sell' },
      ],
      complete: true,
    });
  });

  it('says there are none when the exchange lists none', async () => {
    const { adapter } = fakeBinance(clock(), jsonResponse([]));

    await expect(adapter.getTradesSince(credentials, 'ADAUSDT', SENT)).resolves.toEqual({
      trades: [],
      complete: true,
    });
  });

  // An order number past a JavaScript number's exact digits, as the testnet's account ids are: read digit for digit, or not at all.
  it('reads an order number of 19 digits digit for digit', async () => {
    const text = JSON.stringify([trade({ orderId: '__big__' })]).replace(
      '"__big__"',
      '1234567890123456789',
    );
    const { adapter } = fakeBinance(
      clock(),
      new Response(text, { status: 200, headers: { 'content-type': 'application/json' } }),
    );

    const answer = await adapter.getTradesSince(credentials, 'ADAUSDT', SENT);

    expect(answer.trades).toEqual([{ exchangeOrderId: '1234567890123456789', side: 'buy' }]);
  });

  it('is complete below a full page and says it is not at a full page', async () => {
    const page = (count: number) =>
      jsonResponse(Array.from({ length: count }, (_, i) => trade({ id: i + 1, orderId: i + 1 })));
    const short = fakeBinance(clock(), page(999));
    const full = fakeBinance(clock(), page(1000));

    expect((await short.adapter.getTradesSince(credentials, 'ADAUSDT', SENT)).complete).toBe(true);
    const answer = await full.adapter.getTradesSince(credentials, 'ADAUSDT', SENT);
    expect(answer.complete).toBe(false);
    // Nothing is cut: the whole page is handed over, so a caller can look at all of it.
    expect(answer.trades).toHaveLength(1000);
  });

  describe('the two clocks', () => {
    it('moves the start by how far the exchange is ahead of us', async () => {
      const ahead = 5 * MINUTE;
      const { adapter, calls } = fakeBinance(clock(NOW + ahead), jsonResponse([]));

      await adapter.getTradesSince(credentials, 'ADAUSDT', SENT);

      const query = calls[1]!.url.searchParams;
      expect(query.get('startTime')).toBe(String(SENT.getTime() + ahead - MINUTE));
      expect(query.get('endTime')).toBe(String(NOW + ahead));
    });

    it('moves the start by how far the exchange is behind us', async () => {
      const behind = 5 * MINUTE;
      const { adapter, calls } = fakeBinance(clock(NOW - behind), jsonResponse([]));

      await adapter.getTradesSince(credentials, 'ADAUSDT', SENT);

      const query = calls[1]!.url.searchParams;
      expect(query.get('startTime')).toBe(String(SENT.getTime() - behind - MINUTE));
      expect(query.get('endTime')).toBe(String(NOW - behind));
    });

    it('never asks for a window of more than a day, for an order sent three days ago', async () => {
      const { adapter, calls } = fakeBinance(clock(), jsonResponse([]));
      const threeDaysAgo = new Date(NOW - 3 * DAY);

      await adapter.getTradesSince(credentials, 'ADAUSDT', threeDaysAgo);

      const query = calls[1]!.url.searchParams;
      const start = Number(query.get('startTime'));
      const end = Number(query.get('endTime'));
      expect(start).toBe(threeDaysAgo.getTime() - MINUTE);
      // The day after the send, where a lost request lands - and under the exchange's limit of 24 hours.
      expect(end - start).toBe(DAY - 1);
      expect(end - start).toBeLessThan(DAY);
      expect(end).toBeLessThanOrEqual(NOW);
    });

    it('cannot ask for a send that is in the exchange’s future: that is "could not ask", never "none"', async () => {
      const { adapter, calls } = fakeBinance(clock(), jsonResponse([]));

      await expectReadFailure(
        adapter.getTradesSince(credentials, 'ADAUSDT', new Date(NOW + 10 * MINUTE)),
        'unknown',
      );
      // Only the clock was asked: no window could be made, so no trade was asked about.
      expect(calls).toHaveLength(1);
    });
  });

  describe('when it could not ask', () => {
    it.each([
      ['a 5xx on the exchange’s time', [jsonResponse({ msg: 'down' }, 503)], 'unreachable'],
      ['a time that cannot be read', [jsonResponse({ serverTime: 'later' })], 'unknown'],
      [
        'a 503 on the trades',
        [clock(), jsonResponse({ code: -1000, msg: 'x' }, 503)],
        'unreachable',
      ],
      [
        'a rejected key',
        [clock(), jsonResponse({ code: -2015, msg: 'x' }, 401)],
        'invalid_credentials',
      ],
      ['an answer that is not a list', [clock(), jsonResponse({ trades: [] })], 'unknown'],
      [
        'a trade of another symbol',
        [clock(), jsonResponse([trade({ symbol: 'BTCUSDT' })])],
        'unknown',
      ],
      ['a trade with no side', [clock(), jsonResponse([trade({ isBuyer: undefined })])], 'unknown'],
      [
        'a trade with no order',
        [clock(), jsonResponse([trade({ orderId: undefined })])],
        'unknown',
      ],
      [
        'a trade with a fractional order',
        [clock(), jsonResponse([trade({ orderId: 1.5 })])],
        'unknown',
      ],
      ['a trade with no time', [clock(), jsonResponse([trade({ time: undefined })])], 'unknown'],
    ] as const)('says so for %s, never "none"', async (_name, answers, reason) => {
      const { adapter } = fakeBinance(...answers);

      await expectReadFailure(adapter.getTradesSince(credentials, 'ADAUSDT', SENT), reason);
    });

    it('says unreachable when the connection fails, on either request', async () => {
      const noClock = fakeBinance(new Error('socket hang up'));
      const noTrades = fakeBinance(clock(), new Error('socket hang up'));
      const stalled = fakeBinance(clock(), stalledResponse());

      await expectReadFailure(
        noClock.adapter.getTradesSince(credentials, 'ADAUSDT', SENT),
        'unreachable',
      );
      await expectReadFailure(
        noTrades.adapter.getTradesSince(credentials, 'ADAUSDT', SENT),
        'unreachable',
      );
      await expectReadFailure(
        stalled.adapter.getTradesSince(credentials, 'ADAUSDT', SENT),
        'unreachable',
      );
    });

    it('carries the wait the exchange asks for on a 429', async () => {
      const limited = new Response(JSON.stringify({ code: -1003, msg: 'x' }), {
        status: 429,
        headers: { 'retry-after': '90' },
      });
      const { adapter } = fakeBinance(clock(), limited);

      const error = await expectReadFailure(
        adapter.getTradesSince(credentials, 'ADAUSDT', SENT),
        'unreachable',
      );
      expect(error.retryAfterMs).toBe(90_000);
    });

    it('puts nothing of the request or of the exchange’s text on the error', async () => {
      const { adapter } = fakeBinance(
        clock(),
        jsonResponse({ code: -1000, msg: `secret ${API_SECRET} key ${API_KEY}` }, 503),
      );

      const error = await expectReadFailure(
        adapter.getTradesSince(credentials, 'ADAUSDT', SENT),
        'unreachable',
      );
      expect(error.message).not.toContain(API_SECRET);
      expect(error.message).not.toContain(API_KEY);
      expect(error.message).not.toContain('secret');
    });
  });

  describe('what it refuses to send', () => {
    it.each([
      ['a symbol of the wrong shape', credentials, 'ADA USDT&x=1', 'unknown'],
      ['a lower-case symbol', credentials, 'adausdt', 'unknown'],
      [
        'a key of the wrong shape',
        { apiKey: 'short', apiSecret: 'short' },
        'ADAUSDT',
        'invalid_credentials',
      ],
    ] as const)('asks nothing for %s', async (_name, keys, symbol, reason) => {
      const { adapter, calls } = fakeBinance(clock(), jsonResponse([]));

      await expectReadFailure(adapter.getTradesSince(keys, symbol, SENT), reason);
      expect(calls).toHaveLength(0);
    });

    it('asks nothing for a time that is not a time', async () => {
      const { adapter, calls } = fakeBinance(clock(), jsonResponse([]));

      await expectReadFailure(
        adapter.getTradesSince(credentials, 'ADAUSDT', new Date(Number.NaN)),
        'unknown',
      );
      expect(calls).toHaveLength(0);
    });
  });

  it('reads the real exchange’s host on the mainnet, and the testnet’s on the testnet: one network each', async () => {
    const hosts: string[] = [];
    const record = (answers: Response[]) => async (input: string | URL | Request) => {
      hosts.push(new URL(String(input)).origin);
      return answers.shift() ?? jsonResponse([]);
    };
    const real = createBinanceAdapter({
      network: 'mainnet',
      fetchImpl: record([clock(), jsonResponse([])]) as unknown as typeof fetch,
      now: () => NOW,
    });
    const play = createBinanceAdapter({
      network: 'testnet',
      fetchImpl: record([clock(), jsonResponse([])]) as unknown as typeof fetch,
      now: () => NOW,
    });

    await real.getTradesSince(credentials, 'ADAUSDT', SENT);
    await play.getTradesSince(credentials, 'ADAUSDT', SENT);

    expect(hosts).toEqual([
      'https://api.binance.com',
      'https://api.binance.com',
      'https://testnet.binance.vision',
      'https://testnet.binance.vision',
    ]);
  });
});
