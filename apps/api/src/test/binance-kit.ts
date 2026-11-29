import { vi } from 'vitest';
import type { ExchangeCredentials } from '../exchanges/adapter.js';
import { createBinanceAdapter } from '../exchanges/binance/binance-adapter.js';

/**
 * A stand-in for Binance for the tests of the adapter's parts: answers each call in turn (the last answer repeats) and records what it
 * was sent. Not a test file itself; the tests import it.
 */

// Published, throwaway example values from Binance's documentation.
export const API_KEY = 'vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A';
export const API_SECRET = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j';
export const credentials: ExchangeCredentials = { apiKey: API_KEY, apiSecret: API_SECRET };

export const NOW = 1_700_000_000_000;

export const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * A reply in which one number is written exactly as given, digit for digit: a big number written as a literal in a test would have
 * lost digits before the test ran, so it is put into the reply's TEXT.
 */
export const replyWriting = (
  body: Record<string, unknown>,
  field: string,
  written: string,
): Response => {
  const text = JSON.stringify({ ...body, [field]: '__written__' }).replace(
    '"__written__"',
    () => written,
  );
  return new Response(text, { status: 200, headers: { 'content-type': 'application/json' } });
};

export interface Call {
  readonly url: URL;
  readonly init: RequestInit;
}

export type Answer = Response | Error | (() => Response);

export const fakeBinance = (...answers: Answer[]) => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: new URL(String(input)), init: init ?? {} });
    const answer = answers[calls.length - 1] ?? answers[answers.length - 1];
    if (answer instanceof Error) throw answer;
    if (answer === undefined) throw new Error('fakeBinance has no answer');
    return typeof answer === 'function' ? answer() : answer;
  });
  const adapter = createBinanceAdapter({
    fetchImpl: impl as unknown as typeof fetch,
    now: () => NOW,
  });
  return { adapter, calls, impl };
};

/** A reply whose body fails after the status arrived: the connection dropped, or the deadline passed, mid-reply. */
export const stalledResponse = (status = 200): Response =>
  ({
    status,
    ok: status >= 200 && status < 300,
    text: async () => {
      throw new Error('socket hang up');
    },
  }) as unknown as Response;

/** What Binance answers to `POST /api/v3/order` with `newOrderRespType=FULL`. */
export const orderReply = (overrides: Record<string, unknown> = {}) => ({
  symbol: 'ADAUSDT',
  orderId: 28,
  orderListId: -1,
  clientOrderId: 'order-1',
  transactTime: NOW,
  price: '0.00000000',
  origQty: '22.20000000',
  executedQty: '22.20000000',
  cummulativeQuoteQty: '10.00000000',
  status: 'FILLED',
  timeInForce: 'GTC',
  type: 'MARKET',
  side: 'BUY',
  fills: [
    {
      price: '0.45045045',
      qty: '22.20000000',
      commission: '0.00100000',
      commissionAsset: 'BNB',
      tradeId: 1,
    },
  ],
  ...overrides,
});
