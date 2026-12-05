/**
 * Every number the worker runs on, in one place (docs/engine.md, ADR-5). The relations between them are pinned by
 * `engine.constants.test.ts`: a number moved on its own can break a safety rule that another number rests on.
 */

/** How often the worker looks for work when it found some or none (a few queries a second at most, ADR-3). */
export const POLL_INTERVAL_MS = 1_000;

/** The most signals one tick fans out, and the most bots' orders it works on: a tick stays short so a shutdown waits little. */
export const SIGNALS_PER_TICK = 20;
export const BOTS_PER_TICK = 20;

/** A signal left `processing` this long is given back (the worker that claimed it died or hung). Far above a fan-out of hundreds of bots. */
export const SIGNAL_LOCK_MS = 2 * 60_000;

/** How many times a signal is claimed before it ends `failed` (the first claim included). */
export const SIGNAL_MAX_ATTEMPTS = 5;

/**
 * How long an order that was never sent stays good, counted from the signal's own time (decided with the user, 2026-11-23). After it the
 * price may be far from the signal's, so the order is skipped as `stale`. It covers every retry round (about three minutes) with room.
 */
export const ORDER_VALIDITY_MS = 10 * 60_000;

/**
 * How long a signal that had to wait for an earlier signal of its strategy is left alone before it is claimed again. Short: the earlier one is
 * usually a few milliseconds from done, and the claim skips this one meanwhile, so it never spins on it or holds back another strategy's signals.
 */
export const SIGNAL_REQUEUE_DELAY_MS = 3_000;

/** The most waiting or unfinished proposals one tick looks at (a manual bot has at most one waiting, so this is a number of bots). */
export const PROPOSALS_PER_TICK = 500;

/** How long the worker holds a bot (`Connection.signalLockUntil`) while it works on its order, written with the database's clock. Longer than every exchange call of one step together. */
export const BOT_LOCK_MS = 2 * 60_000;

/**
 * An order is sent only while at least this much of the bot's lock is left: the request's deadline, the window the exchange accepts a signed
 * request in, and room for a slow step. A step that stalled and holds a lock about to lapse sends nothing, because another worker could take
 * the bot and send the same order (the lock is the only fence against two workers).
 */
export const LOCK_MARGIN_BEFORE_SEND_MS = 20_000;

/**
 * How long after an order's last send "the exchange has no such order" is not yet proof. It is more than the exchange's deadline for the
 * request (10 s) plus the window the exchange accepts a signed request in (5 s): after it, a request that timed out can no longer arrive,
 * so an order the exchange does not have is an order that will not appear, and only then may the same id be sent again.
 */
export const NOT_FOUND_PROOF_MS = 30_000;

/**
 * An exchange that does not answer (docs/engine.md, ADR-7). The first failure starts a SERIES for that exchange and network; these are the waits
 * between its tries, ten tries in about eight minutes (the user's rule of 2026-11-25). While the series lasts, nothing of that market is sent or
 * asked but the one check. After the tenth failed try the exchange is `down`: the owners of what waits are due a notice, and it is checked
 * less often.
 */
export const OUTAGE_RETRY_DELAYS_MS: readonly number[] = [
  5_000, 10_000, 20_000, 30_000, 60_000, 60_000, 90_000, 90_000, 120_000,
];
export const OUTAGE_TRIES = OUTAGE_RETRY_DELAYS_MS.length + 1;

/** How often a `down` exchange is checked: every minute for the first hour, then every five minutes. */
export const DOWN_CHECK_EVERY_MS = 60_000;
export const DOWN_SLOW_AFTER_MS = 60 * 60_000;
export const DOWN_SLOW_CHECK_EVERY_MS = 5 * 60_000;

/**
 * A failure this soon after the exchange answered again, with no order accepted by it since, carries the SAME series on: an exchange that answers
 * the check and refuses the orders still reaches `down`, instead of starting a new series from one every time.
 */
export const OUTAGE_SAME_SERIES_WITHIN_MS = 5 * 60_000;

/** How long one worker keeps a due check to itself; longer than the check's own deadline. */
export const PROBE_CLAIM_MS = 30_000;

/**
 * How many times ONE order's own step may fail against the exchange before it waits for its owner (docs/engine.md, decision 5 of the plan of
 * `feature/engine-connectivity`). It bounds an order the exchange refuses again and again while it answers everyone else.
 */
export const ORDER_MAX_EXCHANGE_FAILURES = 10;

/**
 * How many times ONE order is sent for one decision of its owner (or of the system), whatever the failures are: the bound that does not depend on
 * how a failure was classified. At it the order waits for its owner.
 */
export const ORDER_MAX_SENDS = 10;

/**
 * How long after an order's validity ran out the trouble that found it may be reported and still count as having caught it in time: the send
 * happened while it was valid, and its failure takes at most the request's deadline and the signed window to come back.
 */
export const TROUBLE_REPORT_GRACE_MS = 30_000;

/**
 * A check overdue by this much means the series was not watched: the worker was down, or the market was switched off. What happened to the
 * exchange meanwhile is not known, so no order past its usual validity runs by itself after such a series.
 */
export const UNWATCHED_AFTER_MS = ORDER_VALIDITY_MS;

/** How many waiting orders one tick releases or holds after an exchange answered again, and how many held ones it re-checks. */
export const RECOVERY_BATCH = 200;
export const HELD_PER_TICK = 200;

/** How soon the exchange is asked again when it could not be asked, or says an order is still open. */
export const RECHECK_AFTER_MS = 15_000;

/**
 * How long a sent order may stay unresolved before it ends `unconfirmed` (it was sent and the exchange never said what became of it).
 * Long, because ending it frees the bot's next order: the next sell is sized from the balance, so it is safe either way.
 */
export const UNCONFIRMED_AFTER_MS = 60 * 60_000;

/**
 * The account monitor (docs/engine.md, "The account monitor"): each running bot's key is asked about once a day, at most
 * `MONITOR_CHECKS_PER_MINUTE` bots a minute (a check is one signed read of the account, a weight of 20 of the 6,000 an address may spend a
 * minute on Binance, so 20 checks are about 7% of it), one bot every `MONITOR_TICK_MS` in a loop of its own, so a slow exchange never makes
 * a signal or an order wait.
 */
export const MONITOR_CHECK_EVERY_MS = 24 * 60 * 60_000;
export const MONITOR_CHECKS_PER_MINUTE = 20;
export const MONITOR_TICK_MS = 3_000;

/**
 * The balance reader (docs/engine.md, ADR-13): the free amount of the coin a bot buys with is read after an order of the bot ends and once a day
 * for a running bot, in a loop of its own, so a slow exchange never makes a signal or an order wait. A reading is one signed read of the
 * account (weight 20 on Binance), so 20 a minute is about 7% of the 6,000 an address may spend, beside the monitor's 7%. A reading that failed is
 * tried again after `BALANCE_RETRY_AFTER_MS`. The claim of a bot holds it for `BALANCE_CLAIM_LEASE_MS`: a worker that dies leaves the bot due
 * again after that, and the write of a reading is accepted only while the lease it was taken under still stands (an order that ended in between
 * has moved it, and the bot is read again).
 */
export const BALANCE_READ_EVERY_MS = 24 * 60 * 60_000;
export const BALANCE_RETRY_AFTER_MS = 60 * 60_000;
export const BALANCE_CLAIM_LEASE_MS = 5 * 60_000;
export const BALANCE_READS_PER_MINUTE = 20;
export const BALANCE_TICK_MS = 3_000;
