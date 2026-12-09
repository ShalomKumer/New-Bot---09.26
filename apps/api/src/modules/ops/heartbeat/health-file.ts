import { statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { HEALTH_FILE_STALE_AFTER_MS } from '../ops.constants.js';

/**
 * The file by which the worker's container says it works (`deploy/compose.yaml`): the engine loop writes it after a pass, and the
 * health check reads its age. In the temporary folder, the one place a read-only container may write. This file imports no database and
 * no environment, so the check that runs every few seconds starts nothing.
 */
export const HEALTH_FILE_PATH = join(tmpdir(), 'worker-heartbeat');

/** Writes the file; its age is what counts, the time inside is for a person who looks. */
export const writeHealthFile = (at: Date, path: string = HEALTH_FILE_PATH): void => {
  writeFileSync(path, at.toISOString(), 'utf8');
};

/** Whether the file was written recently enough. A file that is not there is not. */
export const isHealthFileFresh = (now: Date, path: string = HEALTH_FILE_PATH): boolean => {
  try {
    return now.getTime() - statSync(path).mtimeMs <= HEALTH_FILE_STALE_AFTER_MS;
  } catch {
    return false;
  }
};
