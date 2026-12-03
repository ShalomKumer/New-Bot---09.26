import {
  MAIL_GIVE_UP_AFTER_MS,
  MAIL_RETRY_BASE_MS,
  MAIL_RETRY_MAX_MS,
} from './outbox.constants.js';

/**
 * How long to wait before the next try of a mail that failed on its `attempts`-th try (the first try is 1): a minute, then two, four and so
 * on, never more than an hour. A provider that is down for a while is asked a few times, not every few seconds.
 */
export const retryDelayMs = (attempts: number): number =>
  Math.min(MAIL_RETRY_MAX_MS, MAIL_RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));

/** Whether a mail about an event at `occurredAt` is too old to be sent any more (`MAIL_GIVE_UP_AFTER_MS`). */
export const isTooOld = (occurredAt: Date, now: Date): boolean =>
  now.getTime() - occurredAt.getTime() >= MAIL_GIVE_UP_AFTER_MS;
