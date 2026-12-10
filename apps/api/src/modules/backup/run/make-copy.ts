import type { mongo } from 'mongoose';
import type { BackupSettings } from '../../../platform/env.js';
import { dumpDatabase } from '../dump/dump-database.js';
import { sealCopy } from '../seal/seal-copy.js';
import { streamOfLines } from '../seal/streams.js';
import type { CopyStore } from '../store/put-copy.js';
import { copyKeyFor } from './copy-due.js';

/**
 * Makes one copy: reads the database, compresses, seals to the owner's public key and puts the sealed bytes into the store. Nothing plain
 * is written anywhere on the way. Returns where it went and how big it is; throws a `BackupError` when any step failed.
 */
export const makeCopy = async ({
  db,
  settings,
  store,
  now,
}: {
  readonly db: mongo.Db;
  readonly settings: Pick<BackupSettings, 'recipient'>;
  readonly store: CopyStore;
  readonly now: () => Date;
}): Promise<{ key: string; bytes: number }> => {
  const sealed = await sealCopy({
    lines: streamOfLines(dumpDatabase({ db, now })),
    recipient: settings.recipient,
  });
  const key = copyKeyFor(now());
  await store.put(key, sealed);
  return { key, bytes: sealed.byteLength };
};
