import { z } from 'zod';
import type { ExchangeNetwork } from '@app/shared';
import { ExchangeAdapterError, type ExchangeCredentials } from '../adapter.js';
import { errorCodeOf } from './binance-errors.js';
import { BINANCE_BASE_URLS } from './binance-hosts.js';
import { parseExchangeJson } from './binance-json.js';
import { signQuery } from './sign.js';

/** The Binance Spot TESTNET's host. The testnet-only exception for the account's withdrawal flag is tied to this very address. */
export const BINANCE_TESTNET_BASE_URL = BINANCE_BASE_URLS.testnet;

/** How far our clock may be from Binance's before it refuses a signed request. */
export const RECV_WINDOW_MS = 5_000;

/** `-1021`: the timestamp we sent is outside `recvWindow` of Binance's clock. Binance answers it before it processes anything. */
const CLOCK_ERROR_CODE = -1021;

const serverTimeSchema = z.object({ serverTime: z.number().int().positive().safe() });

/** The longest ban Binance gives an address ("from 2 minutes to 3 days"): a longer wait it asks for is not believed. */
export const MAX_RETRY_AFTER_MS = 3 * 24 * 60 * 60_000;

/** What Binance answered: the status, and the body as JSON (`undefined` when it was not JSON). */
export interface HttpAnswer {
  readonly status: number;
  readonly ok: boolean;
  readonly body: unknown;
  /** How long Binance asks us to wait before asking again: its `Retry-After` header on a `429` (too many requests) or a `418` (the address is banned). */
  readonly retryAfterMs?: number;
}

/** `Retry-After` in milliseconds, or nothing: only whole seconds above zero, only on the two statuses that carry it, and never more than the longest ban. */
const retryAfterOf = (response: Response): number | undefined => {
  if (response.status !== 429 && response.status !== 418) return undefined;
  const header = response.headers.get('retry-after');
  if (header === null || !/^\d{1,9}$/.test(header)) return undefined;
  const wait = Number(header) * 1_000;
  return wait > 0 ? Math.min(wait, MAX_RETRY_AFTER_MS) : undefined;
};

/**
 * The request did not complete: the connection failed, the deadline passed, or the reply stopped arriving. Whether Binance acted
 * on it is NOT known - the caller of a read says "unreachable", the caller of an order says "outcome unknown".
 */
export class TransportError extends Error {
  constructor() {
    super('The request to the exchange did not complete');
    this.name = 'TransportError';
  }
}

/**
 * Binance's clock could not be read, after it had refused a request for ours (`-1021`). The refused request was not processed,
 * so nothing was done on the exchange. It is an `ExchangeAdapterError`, so a key check reports it as it always did.
 */
export class ClockSyncError extends ExchangeAdapterError {}

export type QueryParams = Readonly<Record<string, string>>;

export interface BinanceHttp {
  /** The one host everything goes to. */
  readonly baseUrl: string;
  /** A public GET: no key, no signature. */
  getPublic(path: string, params: QueryParams, signal: AbortSignal): Promise<HttpAnswer>;
  /**
   * A signed request. If Binance says our clock is off (`-1021`), it asks Binance for its time and sends the request ONCE more -
   * the only retry anywhere in this adapter, and a safe one, because a request refused for its timestamp was never processed.
   * It never retries anything else, and never a request that may have been processed: a `TransportError` goes to the caller.
   */
  signed(
    method: 'GET' | 'POST',
    path: string,
    params: QueryParams,
    credentials: ExchangeCredentials,
    signal: AbortSignal,
  ): Promise<HttpAnswer>;
}

export interface BinanceHttpDependencies {
  /** Which market to talk to: its host comes from the closed map (`binance-hosts.ts`), never from a setting. The testnet when not named. */
  readonly network?: ExchangeNetwork;
  /** Injected so tests can stand in for Binance. */
  readonly fetchImpl?: typeof fetch;
  /** Injected so tests control the clock. */
  readonly now?: () => number;
}

/** Builds the HTTP side of the adapter: one host, signed requests, one clock retry, and replies read as JSON. */
export const createBinanceHttp = ({
  network = 'testnet',
  fetchImpl = fetch,
  now = Date.now,
}: BinanceHttpDependencies = {}): BinanceHttp => {
  const baseUrl = BINANCE_BASE_URLS[network];

  /**
   * The body as JSON (a long id keeps every digit, `binance-json`), or `undefined` if what arrived cannot be read as JSON. A failure
   * while the text is still arriving - the deadline passing, the connection dropping mid-reply - is a reply that did not finish
   * arriving, not one we could not understand.
   */
  const readJson = async (response: Response): Promise<unknown> => {
    let text: string;
    try {
      text = await response.text();
    } catch {
      throw new TransportError();
    }
    try {
      return parseExchangeJson(text);
    } catch {
      return undefined;
    }
  };

  const send = async (
    url: string,
    method: 'GET' | 'POST',
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<HttpAnswer> => {
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        headers,
        // A signed request must go to the one host we chose; a redirect would carry it elsewhere.
        redirect: 'error',
        signal,
      });
    } catch {
      throw new TransportError();
    }
    const retryAfterMs = retryAfterOf(response);
    return {
      status: response.status,
      ok: response.ok,
      body: await readJson(response),
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    };
  };

  const getPublic: BinanceHttp['getPublic'] = (path, params, signal) => {
    const query = new URLSearchParams(params).toString();
    return send(`${baseUrl}${path}${query === '' ? '' : `?${query}`}`, 'GET', {}, signal);
  };

  /** Binance's own time, for the one retry. */
  const serverTime = async (signal: AbortSignal): Promise<number> => {
    let answer: HttpAnswer;
    try {
      answer = await getPublic('/api/v3/time', {}, signal);
    } catch {
      throw new ClockSyncError('unreachable');
    }
    if (!answer.ok) throw new ClockSyncError('unreachable');
    const parsed = serverTimeSchema.safeParse(answer.body);
    if (!parsed.success) throw new ClockSyncError('unknown');
    return parsed.data.serverTime;
  };

  const signed: BinanceHttp['signed'] = async (method, path, params, credentials, signal) => {
    const attempt = (timestamp: number): Promise<HttpAnswer> => {
      const query = new URLSearchParams({
        ...params,
        recvWindow: String(RECV_WINDOW_MS),
        timestamp: String(timestamp),
      }).toString();
      const signature = signQuery(query, credentials.apiSecret);
      return send(
        `${baseUrl}${path}?${query}&signature=${signature}`,
        method,
        { 'X-MBX-APIKEY': credentials.apiKey },
        signal,
      );
    };

    const first = await attempt(now());
    if (errorCodeOf(first) !== CLOCK_ERROR_CODE) return first;
    // Our clock is off. Say it again in Binance's own time, once.
    return attempt(await serverTime(signal));
  };

  return { baseUrl, getPublic, signed };
};
