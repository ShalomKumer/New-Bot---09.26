import { ExchangeAdapterError, type ExchangeCredentials } from '../adapter.js';
import { readFailureOf } from './binance-errors.js';
import {
  TransportError,
  type BinanceHttp,
  type HttpAnswer,
  type QueryParams,
} from './binance-http.js';

/**
 * Turns the answer of a READ into its body or into an `ExchangeAdapterError` (a read cannot have created anything, so a failure
 * is only "could not ask"). Nothing from the request or from Binance's text is put on the error.
 */
export const bodyOfRead = (answer: HttpAnswer): unknown => {
  const failure = readFailureOf(answer);
  // A clock that is still wrong after the one retry is not the key's fault and not the user's: worth retrying.
  if (failure === 'clock') throw new ExchangeAdapterError('unreachable');
  if (failure !== undefined)
    throw new ExchangeAdapterError(failure, undefined, answer.retryAfterMs);
  return answer.body;
};

/** Runs a request and maps a connection that did not complete to "unreachable". */
const guarded = async (run: () => Promise<HttpAnswer>): Promise<HttpAnswer> => {
  try {
    return await run();
  } catch (error) {
    if (error instanceof TransportError) throw new ExchangeAdapterError('unreachable');
    throw error;
  }
};

/** A signed read, as its body. Throws `ExchangeAdapterError` for anything that is not an answer we can use. */
export const readSigned = async (
  http: BinanceHttp,
  path: string,
  params: QueryParams,
  credentials: ExchangeCredentials,
  signal: AbortSignal,
): Promise<unknown> =>
  bodyOfRead(await guarded(() => http.signed('GET', path, params, credentials, signal)));

/** A public read, as its answer. The caller decides what a refusal means (an unknown symbol is not "unknown"). */
export const readPublic = (
  http: BinanceHttp,
  path: string,
  params: QueryParams,
  signal: AbortSignal,
): Promise<HttpAnswer> => guarded(() => http.getPublic(path, params, signal));

/** A signed read whose refusal the caller wants to see (an order that does not exist is `-2013`, not a failure). */
export const answerOfSigned = (
  http: BinanceHttp,
  path: string,
  params: QueryParams,
  credentials: ExchangeCredentials,
  signal: AbortSignal,
): Promise<HttpAnswer> => guarded(() => http.signed('GET', path, params, credentials, signal));
