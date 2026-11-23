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
/** `-1001` internal error, `-1006` unexpected reply, `-1007` timeout waiting for the backend: Binance itself says the execution status is unknown. */
const STATUS_UNKNOWN_CODES: ReadonlySet<number> = new Set([-1001, -1006, -1007]);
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
 * What a failed ORDER request means. The order is known not to exist only when Binance positively refused the request: a 4xx
 * with one of its error codes, or a bare 429 / 418 / 403 / 451 (refused before it was processed). A 5xx, a code that says "status
 * unknown", and an answer we cannot read as a refusal all leave the order possibly placed: `outcomeUnknown`.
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
    if (message.includes('duplicate')) return { kind: 'duplicate_order', outcomeUnknown: false };
    return { kind: 'unknown', outcomeUnknown: false };
  }
  // A refusal in Binance's own words that we do not know: final, and not ours to guess at.
  if (code !== undefined && answer.status >= 400 && answer.status < 500) {
    return { kind: 'unknown', outcomeUnknown: false };
  }
  // No code, not a status that says "refused": we cannot say the order does not exist.
  return { kind: 'unknown', outcomeUnknown: true };
};
