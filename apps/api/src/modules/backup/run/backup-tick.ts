import type { mongo } from 'mongoose';
import type { BackupSettings } from '../../../platform/env.js';
import type { Logger } from '../../../platform/logger.js';
import { armPulse, readPulse, storePulse } from '../../ops/heartbeat/pulse.js';
import { BACKUP_RETRY_AFTER_FAILURE_MS } from '../backup.constants.js';
import { BackupError } from '../backup.errors.js';
import type { CopyStore } from '../store/put-copy.js';
import { isCopyDue } from './copy-due.js';
import { makeCopy } from './make-copy.js';

export interface BackupTickDependencies {
  readonly db: mongo.Db;
  readonly settings: Pick<BackupSettings, 'recipient'>;
  readonly store: CopyStore;
  readonly logger: Logger;
  readonly now: () => Date;
}

/** What may be logged of a failure: the code of ours and the status of the store's refusal; never a message that could carry data. */
const failureFacts = (error: unknown): Record<string, unknown> =>
  error instanceof BackupError
    ? {
        code: error.code,
        status: error.detail?.status ?? null,
        s3Code: error.detail?.s3Code ?? null,
      }
    : { error: error instanceof Error ? error.name : 'unknown' };

/**
 * One look of the copy loop: when a copy is due (none since the latest 03:30 Israel time), makes it, and only after it reached the bucket
 * stores the pulse the monitoring watches. It is NOT wrapped in `beating`: a look that finds nothing due must not look like a copy, or the
 * 26-hour alarm could never fire. A failed copy is logged by its code and tried again after an hour, not at every look. It never throws.
 */
export const createBackupTick = ({
  db,
  settings,
  store,
  logger,
  now,
}: BackupTickDependencies): (() => Promise<void>) => {
  let failedAt: number | null = null;
  return async () => {
    const at = now();
    if (failedAt !== null && at.getTime() - failedAt < BACKUP_RETRY_AFTER_FAILURE_MS) return;
    try {
      // The first look writes down that a copy is expected from now on, so a copy that never comes is counted from here.
      await armPulse('backup', at);
      if (!isCopyDue({ now: at, lastCopyAt: await readPulse('backup') })) return;
      const { key, bytes } = await makeCopy({ db, settings, store, now });
      await storePulse('backup', now());
      failedAt = null;
      logger.info(
        { key, bytes, ms: now().getTime() - at.getTime() },
        'The daily copy of the database was made',
      );
    } catch (error) {
      failedAt = at.getTime();
      logger.error(failureFacts(error), 'The daily copy of the database failed');
    }
  };
};
