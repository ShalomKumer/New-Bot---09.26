/** The numbers of the site's own monitoring (docs/deploy.md, "Monitoring"). */

/**
 * The loops of the worker (`worker.ts`), each with a pulse of its own. The last, the daily copy of the database, is not a loop that
 * passes all the time: its pulse is "the last copy that reached the bucket", written only after a copy succeeded.
 */
export const OPS_LOOPS = ['engine', 'account_monitor', 'balance', 'mail', 'backup'] as const;
export type OpsLoop = (typeof OPS_LOOPS)[number];

/** How long a loop may go without finishing a pass before it is silent. The engine is the one that moves money. */
export const LOOP_SILENT_AFTER_MS: Readonly<Record<OpsLoop, number>> = {
  engine: 5 * 60_000,
  account_monitor: 15 * 60_000,
  balance: 15 * 60_000,
  mail: 15 * 60_000,
  // A copy a day, at 03:30 Israel time: the longest gap between two copies is 25 hours (the night the clocks go back), so 26 hours of
  // silence is one copy missed, and the alarm is not a false one on the longest night.
  backup: 26 * 60 * 60_000,
};

/**
 * The loops whose silence is judged from their own last pulse alone. For the others a pulse that is missing or old is not judged until the
 * watch has seen the whole silence itself (right after a start of the API the worker may not have beaten yet). The copy's pulse is written
 * once a day and survives a restart of the API, so an old one is old whatever the API was doing - and a restart every few hours must not
 * be able to keep the alarm quiet for ever.
 */
export const LOOPS_JUDGED_BY_THEIR_OWN_PULSE: readonly OpsLoop[] = ['backup'];

/** A loop writes its pulse at most this often: the engine passes every second, and every write is a write to the database. */
export const BEAT_EVERY_MS = 30_000;

/** The worker's own health check (`scripts/worker-health.ts`) refuses a pulse file older than this. */
export const HEALTH_FILE_STALE_AFTER_MS = LOOP_SILENT_AFTER_MS.engine;

/** A signal that arrived longer ago than this and is still not handled is stuck. */
export const SIGNAL_STUCK_AFTER_MS = 5 * 60_000;

/** A mail given up within this long is still told about. */
export const GIVEN_UP_WINDOW_MS = 24 * 60 * 60_000;

/** An exchange that is `down` longer than this is told about. */
export const MARKET_DOWN_AFTER_MS = 30 * 60_000;

/** How often the API looks at all of the above. */
export const WATCH_INTERVAL_MS = 60_000;

/** At most one "a problem started" mail about one problem in this long, so one that comes and goes does not flood. */
export const START_MAIL_GAP_MS = 60 * 60_000;

/** How long one pass holds a problem while its mail is being sent. */
export const SEND_LEASE_MS = 2 * 60_000;

/** How often the outside service is told that all is well, and how long that request may take. */
export const PING_EVERY_MS = 5 * 60_000;
export const PING_TIMEOUT_MS = 10_000;
