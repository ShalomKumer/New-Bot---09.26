import { describe, expect, it, vi } from 'vitest';
import { ExchangeAdapterError } from '../adapter.js';
import { ExchangeOrderError } from '../exchange-order.types.js';
import { createBinanceAdapter } from './binance-adapter.js';
import { orderFailureOf, readFailureOf } from './binance-errors.js';
import { createBinanceHttp, MAX_RETRY_AFTER_MS, type HttpAnswer } from './binance-http.js';

/**
 * What the engine needs to know when Binance does not answer: that it is the EXCHANGE that is not answering (and not a key or a request),
 * how long it asked us to wait, and a way to ask "are you there?" without a key.
 */
const API_KEY = 'a'.repeat(64);
const CREDENTIALS = { apiKey: API_KEY, apiSecret: 'a-secret' };
const SIGNAL = (): AbortSignal => AbortSignal.timeout(5_000);

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

const answer = (status: number, body: unknown): HttpAnswer => ({
  status,
  ok: status >= 200 && status < 300,
  body,
});

const adapterAnswering = (response: () => Response) => {
  const fetchImpl = vi.fn(() => Promise.resolve(response()));
  return {
    fetchImpl,
    adapter: createBinanceAdapter({ fetchImpl: fetchImpl as unknown as typeof fetch }),
  };
};

describe('a read that says the exchange is not answering', () => {
  it.each([
    [400, -1001],
    [400, -1003],
    [200, -1006],
    [408, -1007],
    [400, -1008],
  ])('is "unreachable" for a %i with the code %i, whatever the status', (status, code) => {
    const failed: HttpAnswer = { status, ok: false, body: { code } };
    expect(readFailureOf(failed)).toBe('unreachable');
  });

  it('is still the key\'s fault for a rejected key, even under a status that says "busy"', () => {
    expect(readFailureOf(answer(429, { code: -2015 }))).toBe('invalid_credentials');
  });

  it('keeps "server is overloaded" on an order as a transient failure whose outcome is unknown', () => {
    expect(orderFailureOf(answer(400, { code: -1008 }))).toEqual({
      kind: 'transient',
      outcomeUnknown: true,
    });
  });
});

describe('how long Binance asks us to wait (Retry-After)', () => {
  const retryAfterOf = async (status: number, headers: Record<string, string>) => {
    const http = createBinanceHttp({
      fetchImpl: (() => Promise.resolve(reply(status, {}, headers))) as unknown as typeof fetch,
    });
    return (await http.getPublic('/api/v3/ping', {}, SIGNAL())).retryAfterMs;
  };

  it.each([429, 418])('is read from a %i, in seconds', async (status) => {
    expect(await retryAfterOf(status, { 'retry-after': '120' })).toBe(120_000);
  });

  it('is capped at the longest ban Binance gives', async () => {
    expect(await retryAfterOf(418, { 'retry-after': '99999999' })).toBe(MAX_RETRY_AFTER_MS);
  });

  it.each([
    ['no header', 429, {}],
    ['a header that is not a number', 429, { 'retry-after': 'soon' }],
    ['a negative number', 429, { 'retry-after': '-5' }],
    ['zero', 429, { 'retry-after': '0' }],
    ['a date', 429, { 'retry-after': 'Wed, 21 Oct 2026 07:28:00 GMT' }],
    ['another status', 503, { 'retry-after': '60' }],
  ])('is nothing for %s', async (_name, status, headers) => {
    expect(await retryAfterOf(status, headers as Record<string, string>)).toBeUndefined();
  });

  it('travels on the error of a read', async () => {
    const { adapter } = adapterAnswering(() => reply(429, { code: -1003 }, { 'retry-after': '7' }));

    const error = await adapter.getFreeBalance(CREDENTIALS, 'USDT').catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ExchangeAdapterError);
    expect(error).toMatchObject({ reason: 'unreachable', retryAfterMs: 7_000 });
  });

  it('travels on the error of an order', async () => {
    const { adapter } = adapterAnswering(() => reply(418, { code: -1003 }, { 'retry-after': '9' }));

    const error = await adapter
      .placeMarketBuy(CREDENTIALS, { symbol: 'BTCUSDT', clientOrderId: 'abc', quoteAmount: '10' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ExchangeOrderError);
    expect(error).toMatchObject({ kind: 'transient', outcomeUnknown: false, retryAfterMs: 9_000 });
  });
});

describe('asking whether the exchange answers', () => {
  it('is one public request with no key and no signature', async () => {
    const { adapter, fetchImpl } = adapterAnswering(() => reply(200, {}));

    await adapter.checkAvailability();

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://testnet.binance.vision/api/v3/ping');
    expect(init.headers).toEqual({});
  });

  it('asks the real exchange at its own address', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(reply(200, {})));
    const adapter = createBinanceAdapter({
      network: 'mainnet',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await adapter.checkAvailability();

    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(
      'https://api.binance.com/api/v3/ping',
    );
  });

  it.each([
    [503, {}],
    [429, { code: -1003 }],
    [404, {}],
    [200, undefined],
  ])('says no for a %i', async (status, body) => {
    const { adapter } = adapterAnswering(() =>
      body === undefined ? new Response('not json', { status }) : reply(status, body),
    );

    await expect(adapter.checkAvailability()).rejects.toBeInstanceOf(ExchangeAdapterError);
  });

  it('says no when the connection does not complete', async () => {
    const adapter = createBinanceAdapter({
      fetchImpl: (() => Promise.reject(new Error('ECONNRESET'))) as unknown as typeof fetch,
    });

    await expect(adapter.checkAvailability()).rejects.toMatchObject({ reason: 'unreachable' });
  });
});
