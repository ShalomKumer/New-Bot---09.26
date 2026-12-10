import { z } from 'zod';

/** Which way an order trades: `buy` opens a position, `sell` closes it (long-only, like a signal). */
export const orderSideSchema = z.enum(['buy', 'sell']);
export type OrderSide = z.infer<typeof orderSideSchema>;

/** How an order is priced: at the market, or at a limit price. */
export const orderTypeSchema = z.enum(['market', 'limit']);
export type OrderType = z.infer<typeof orderTypeSchema>;

/**
 * What happened to a single subscriber's order for a single signal (docs/engine.md, ADR-5).
 *
 * Two states are NOT over, and they block the bot's next order:
 * - `pending`: never sent. It may wait for its turn or its retry, and it may still be skipped.
 * - `submitted`: sent, or about to be - the order MAY EXIST on the exchange. Only the exchange's own answer to "do you have the order
 *   with our id?" moves it: never the clock, a retry cap or the reaper. (An order the exchange is proved NOT to have goes back to `pending`.)
 *
 * One state waits for the OWNER, and blocks nothing:
 * - `held`: the order was not done - the exchange did not answer, or refused the bot's key (docs/engine.md, ADR-10) - and now waits for its owner
 *   to renew it or give it up. No order exists on the exchange. The worker never sends it; a newer signal, a pause or a change of the bot closes it (docs/engine.md, ADR-7).
 *
 * The rest are final:
 * - `filled`, `partially_filled`: it traded (`partially_filled`: an order the exchange closed with part of it filled);
 * - `rejected`: the exchange refused it, or closed it with nothing filled - no trade;
 * - `failed`: we did not send it (no dollars, a symbol that does not trade) or ran out of retries after proved refusals;
 * - `skipped`: it never ran, for a reason (`orderSkipReasonSchema`) - the order was stale, the bot stopped, there was nothing to sell;
 * - `unconfirmed`: it WAS sent and we never learned what happened. The record never says "no trade" when there may have been one.
 */
export const orderStatusSchema = z.enum([
  'pending',
  'submitted',
  'held',
  'filled',
  'partially_filled',
  'rejected',
  'failed',
  'skipped',
  'unconfirmed',
]);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

/** The states that are not over: the head of a bot's queue is its oldest order in one of these. The head query, the reaper and the index all read this one list. */
export const UNFINISHED_ORDER_STATUSES = [
  'pending',
  'submitted',
] as const satisfies readonly OrderStatus[];

/** True once nothing will happen to an order any more: neither the worker nor its owner. A `held` order is not finished: its owner can renew it. */
export const isFinishedOrderStatus = (status: OrderStatus): boolean =>
  status !== 'held' && !(UNFINISHED_ORDER_STATUSES as readonly OrderStatus[]).includes(status);

/** Why an order that never ran was `skipped`. One list: the record, the log and the page that shows it use these words. */
export const orderSkipReasonSchema = z.enum([
  /** It was not sent within its validity (`ORDER_VALIDITY_MS`): the price may be far from the signal's. */
  'stale',
  /** The bot was paused, disabled or stopped before the order went out. */
  'bot_not_active',
  /** The exchange had rejected the account's key. */
  'account_unusable',
  /** The bot was moved to another sub-account after the order was made for the old one. */
  'account_changed',
  /** The bot was deleted. */
  'connection_gone',
  /** An automatic order that was never sent, and its bot was made manual: the owner asked for nothing to go out without them. */
  'mode_changed',
  /** The owner is suspended or closing. */
  'owner_inactive',
  /** A sell, and the account holds none of the coin (or less than the exchange will sell). */
  'nothing_to_sell',
  /** An order of the REAL market, and the site has the real exchange closed (`REAL_MONEY_OPEN` is off - the kill switch): nothing goes out. */
  'real_money_not_allowed',
  /** An order of the REAL market, and its owner has turned two-factor off since the bot was connected: real money is not traded without it. */
  'two_factor_off',
  /** It waited for the exchange (or for its owner) and a signal of the OTHER side arrived: the two cancel each other and neither is traded. */
  'cancelled_out',
  /** It waited for the exchange (or for its owner) and a newer signal of the SAME side took its place. */
  'replaced',
  /** It waited for its owner, who gave it up. */
  'dismissed_by_owner',
]);
export type OrderSkipReason = z.infer<typeof orderSkipReasonSchema>;

/**
 * How an exchange failure is classified. This drives whether we retry.
 * Only `transient` is ever retried.
 */
export const failureKindSchema = z.enum([
  'transient',
  'insufficient_balance',
  'invalid_credentials',
  'permission_denied',
  'symbol_unsupported',
  'duplicate_order',
  'unknown',
]);
export type FailureKind = z.infer<typeof failureKindSchema>;

/** True only for a failure worth trying again (`transient`); every other kind needs a person or a new signal. */
export const isRetryableFailure = (kind: FailureKind): boolean => kind === 'transient';
