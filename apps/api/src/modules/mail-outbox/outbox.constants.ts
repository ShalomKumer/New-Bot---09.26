/**
 * Every number the outbox of the engine's mails runs on, in one place (docs/engine.md, ADR-8). The relations between them are pinned by
 * `outbox.constants.test.ts`: a number moved on its own can break a rule another number rests on.
 */

/** How often the worker looks for a mail that is due. */
export const MAIL_TICK_MS = 5_000;

/** The most mails one tick sends: a tick stays short, so a shutdown waits little and a long list of mails never starves the signals. */
export const MAILS_PER_TICK = 20;

/**
 * How long a worker holds a mail it took (`leaseUntil`). Longer than the mail provider's own deadline (a connection of 5 s and a request of
 * 10 s, `ses-mailer.ts`) with room for building the letter, so a mail still on its way is never taken by a second worker.
 */
export const MAIL_LEASE_MS = 60_000;

/** The wait after the first failed try; each next wait doubles, up to `MAIL_RETRY_MAX_MS`. */
export const MAIL_RETRY_BASE_MS = 60_000;
export const MAIL_RETRY_MAX_MS = 60 * 60_000;

/** A mail still not sent this long after the event it is about is given up: it would say something that is no longer news. */
export const MAIL_GIVE_UP_AFTER_MS = 24 * 60 * 60_000;

/** How long a row that was sent or given up stays (decided with the user, 2026-12-03): a week to answer "I never got the mail", then the database erases it. */
export const MAIL_KEPT_MS = 7 * 24 * 60 * 60_000;
