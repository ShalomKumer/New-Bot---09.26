/**
 * The numbers of the daily second copy of the database (docs/database.md, "Backups"), in one place so the schedule, the limits and the alarm
 * read the same ones.
 */

/** What the first line of a copy says it is, and the version of its layout: a restore refuses a layout it does not know. */
export const BACKUP_FORMAT = 'skm-backup';
export const BACKUP_FORMAT_VERSION = 1;

/** The copy is made once a day at this local time in Israel (the owner's day); a server that was down makes it when it is back. */
export const BACKUP_TIME_ZONE = 'Asia/Jerusalem';
export const BACKUP_LOCAL_HOUR = 3;
export const BACKUP_LOCAL_MINUTE = 30;

/** How often the worker looks at the clock to see whether a copy is due. A look that finds nothing due costs nothing. */
export const BACKUP_TICK_MS = 5 * 60_000;

/** After a copy failed, the worker waits this long before it tries the whole copy again: a refused bucket must not be hit every tick. */
export const BACKUP_RETRY_AFTER_FAILURE_MS = 60 * 60_000;

/**
 * The most a sealed copy may weigh (it is held in memory: S3 needs the length of a single PUT). Past it the copy fails and the alarm says so -
 * the answer then is a multipart upload, a later branch, and the number is written in `docs/database.md`.
 */
export const MAX_SEALED_COPY_BYTES = 100 * 1024 * 1024;

/** How many documents one insert of a restore carries. */
export const RESTORE_BATCH_SIZE = 500;

/** The tries of one upload: the first and two more, after these pauses. A refusal that a retry cannot change (a 403) is not retried. */
export const UPLOAD_PAUSES_MS: readonly number[] = [1_000, 5_000];

/** One try of the upload gives up after this long, so a connection that hangs cannot hold the copy loop (and a shutdown) for ever. */
export const UPLOAD_TIMEOUT_MS = 10 * 60_000;

/** Where in the bucket the copies go; the key of one copy carries its own moment, so a copy never overwrites another. */
export const BACKUP_KEY_PREFIX = 'copies';
