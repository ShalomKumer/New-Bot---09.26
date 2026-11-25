import { ExchangeAdapterError } from '../adapter.js';
import type { BinanceHttp } from './binance-http.js';
import { bodyOfRead, readPublic } from './binance-reads.js';

/** One look at whether Binance answers gives up after this. */
const PING_DEADLINE_MS = 10_000;

/**
 * Binance's own connectivity test (`GET /api/v3/ping`, weight 1, no key): an answer it can read (`{}`) means the exchange answers. Anything else
 * - a page that is not JSON, as a maintenance screen would be - is not an answer.
 */
export const checkAvailability = async (http: BinanceHttp): Promise<void> => {
  const answer = await readPublic(http, '/api/v3/ping', {}, AbortSignal.timeout(PING_DEADLINE_MS));
  const body = bodyOfRead(answer);
  if (typeof body !== 'object' || body === null) throw new ExchangeAdapterError('unknown');
};
