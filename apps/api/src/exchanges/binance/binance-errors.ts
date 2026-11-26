import { z } from 'zod';
import type { FailureKind } from '@app/shared';
import type { ExchangeAdapterFailureReason } from '../adapter.js';
import type { HttpAnswer } from './binance-http.js';

/** Binance error codes that mean "this key, signature or permission is not accepted". */
const CREDENTIAL_ERROR_CODES: ReadonlySet<number> = new Set([-1022, -2008, -2014, -2015]);
/** `-1021`: the timestamp we sent is outside `recvWindow` of Binance's clock. */
const CLOCK_ERROR_CODE = -1021;
/** "Unknown order sent": the exchange has no order with that id. */
export const UNKNOWN_ORDER_CODE = -2013;
/** "Invalid symbol". */
export const INVALID_SYMBOL_CODE = -1121;
/**
 * `-1001` internal error, `-1006` unexpected reply, `-1007` timeout waiting for the backend, `-1008` server overloaded: Binance does not say what
 * became of the request, so an order may exist.
 */
const STATUS_UNKNOWN_CODES: ReadonlySet<number> = new Set([-1001, -1006, -1007, -1008]);
/** `-1003`: too many requests. */
const RATE_LIMIT_CODE = -1003;
/** `-2010`: a new order was rejected; the reason is in the message. */
const ORDER_REJECTED_CODE = -2010;

// Only what we rely on: Binance adds fields over time, so this is not strict.
const errorBodySchema = z.object({ code: z.number().int(), msg: z.string().optional() });

/** Binance's own error code from an answer, or `undefined` when the body has none. */
export const errorCodeOf = (answer: HttpAnswer): number | undefined => {
  const parsed = errorBodySchema.safeParse(answer.body);
  return parsed.success ? parsed.data.code : undefined;
};

/** Binance's message, used only to tell two rejections that share a code apart. It is never kept, logged or shown. */
const errorMessageOf = (answer: HttpAnswer): string => {
  const parsed = errorBodySchema.safeParse(answer.body);
  return parsed.success ? (parsed.data.msg ?? '') : '';
};

/** Why a read failed: the adapter's reasons, plus `clock` (the retry ran out; the caller says "unreachable"). */
export type ReadFailure = ExchangeAdapterFailureReason | 'clock';

/** Rate limited (429), banned for it (418), blocked by the edge (403), refused for our region (451), or Binance is down (5xx). */
const isUnreachableStatus = (status: number): boolean =>
  status === 429 || status === 418 || status === 403 || status === 451 || status >= 500;

/** What a failed READ says, or `undefined` when the answer is fine. A read cannot have created anything, so this is only "could not ask". */
export const readFailureOf = (answer: HttpAnswer): ReadFailure | undefined => {
  if (answer.ok) return undefined;

  const code = errorCodeOf(answer);
  if (code === CLOCK_ERROR_CODE) return 'clock';
  if (code !== undefined && CREDENTIAL_ERROR_CODES.has(code)) return 'invalid_credentials';
  // Binance's own servers, busy or broken, and our own rate limit: the exchange is not answering us, whatever status carries it.
  if (code !== undefined && (STATUS_UNKNOWN_CODES.has(code) || code === RATE_LIMIT_CODE)) {
    return 'unreachable';
  }

  if (answer.status === 401) return 'invalid_credentials';
  // None of this says anything about the key.
  if (isUnreachableStatus(answer.status)) return 'unreachable';
  return 'unknown';
};

/** What a failed order request means: our kind of failure, and whether the order may exist. */
export interface OrderFailure {
  readonly kind: FailureKind;
  readonly outcomeUnknown: boolean;
}

/**
 * Codes that are a plain refusal of the request, before anything was processed: the key and the signature (-1002, -1022, -2008, -2014,
 * -2015), too many requests (-1003), the message and the order's parameters and filters (-1013, -1014, -1015, -1020 and the whole -11xx
 * range, which includes -1121 "invalid symbol"), the clock (-1021) and a rejected new order (-2010). Everything else Binance can say -
 * above all the -10xx errors of its own servers ("an unknown error occurred while processing the request", "server busy") - does NOT say
 * the request was refused, and the order may exist.
 */
const REFUSAL_CODES: ReadonlySet<number> = new Set([
  -1002, -1003, -1013, -1014, -1015, -1020, -1021, -1022, -2008, -2010, -2014, -2015,
]);
const isParameterError = (code: number): boolean => code <= -1100 && code >= -1199;

/**
 * What a failed ORDER request means. The order is known not to exist only when Binance positively REFUSED the request: a 4xx with a code
 * from the list above, or a bare 429 / 418 / 403 / 451 (refused before it was processed). A 5xx, a code that says "status unknown", a code
 * we do not know and an answer with no code at all all leave the order possibly placed: `outcomeUnknown` is the default, and a refusal has
 * to be proved. A duplicate id is not a refusal either: it says an order with that id EXISTS, so the caller reads it by id.
 */
export const orderFailureOf = (answer: HttpAnswer): OrderFailure => {
  const code = errorCodeOf(answer);
  const refusedStatus =
    answer.status === 429 ||
    answer.status === 418 ||
    answer.status === 403 ||
    answer.status === 451;

  if (code !== undefined && STATUS_UNKNOWN_CODES.has(code)) {
    return { kind: 'transient', outcomeUnknown: true };
  }
  if (answer.status >= 500) return { kind: 'transient', outcomeUnknown: true };

  if (code === CLOCK_ERROR_CODE) return { kind: 'transient', outcomeUnknown: false };
  if (code === RATE_LIMIT_CODE || refusedStatus)
    return { kind: 'transient', outcomeUnknown: false };
  if (code !== undefined && CREDENTIAL_ERROR_CODES.has(code)) {
    return { kind: 'invalid_credentials', outcomeUnknown: false };
  }
  if (code === INVALID_SYMBOL_CODE) return { kind: 'symbol_unsupported', outcomeUnknown: false };
  if (code === ORDER_REJECTED_CODE) {
    const message = errorMessageOf(answer).toLowerCase();
    if (message.includes('insufficient balance')) {
      return { kind: 'insufficient_balance', outcomeUnknown: false };
    }
    // An order with this id exists (or did): not "no order", so the caller must read it.
    if (message.includes('duplicate')) return { kind: 'duplicate_order', outcomeUnknown: true };
    return { kind: 'unknown', outcomeUnknown: false };
  }
  if (
    code !== undefined &&
    answer.status >= 400 &&
    answer.status < 500 &&
    (REFUSAL_CODES.has(code) || isParameterError(code))
  ) {
    return { kind: 'unknown', outcomeUnknown: false };
  }
  // A code we do not know, or none: Binance did not say it refused, so we cannot say the order does not exist.
  return { kind: 'unknown', outcomeUnknown: true };
};
