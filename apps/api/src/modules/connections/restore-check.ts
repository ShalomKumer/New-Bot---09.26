import mongoose from 'mongoose';
import { ConnectionModel } from '../../platform/db/models.js';
import { loadCredentials } from '../engine/execution/load-credentials.js';

/** What a restored database holds, in numbers: how many documents each collection has, and how many stored exchange keys open. */
export interface RestoreReport {
  /** Documents per model, by the model's name. */
  readonly counts: Readonly<Record<string, number>>;
  /** Exchange keys: how many bots hold one, how many open with the encryption key given, and how many do not. */
  readonly keys: { readonly total: number; readonly opened: number; readonly notOpened: number };
}

/**
 * The exit code of the check: 0 when every stored key opened, 1 when one did not (the backup and the key do not belong together, or a row is
 * damaged), 2 when the database holds no key at all, so nothing was proven about the key.
 */
export const exitCodeFor = ({ keys }: RestoreReport): 0 | 1 | 2 => {
  if (keys.notOpened > 0) return 1;
  return keys.total === 0 ? 2 : 0;
};

/**
 * Proves a database that was restored from a backup is a database this deployment can use (docs/deploy.md, "A restore, tried"):
 * it counts what is in every collection, and opens every stored exchange key with the encryption key - the proof that the backup and
 * the key belong together, since a key that was lost or changed makes every stored credential unreadable (docs/database.md).
 *
 * Read only, and nothing it opens leaves it: a key is opened by the same function the worker uses, kept in memory for that one bot,
 * and counted. No key, no id, no address and no name is returned, logged or printed - only numbers.
 */
export const checkRestore = async ({
  encryptionKey,
}: {
  readonly encryptionKey: Buffer;
}): Promise<RestoreReport> => {
  const counts: Record<string, number> = {};
  for (const model of Object.values(mongoose.models)) {
    // Exact, not the collection's own estimate: right after a snapshot restore the metadata is what is least to be trusted.
    counts[model.modelName] = await model.countDocuments();
  }

  const ids = await ConnectionModel.find().select('_id').lean();
  let opened = 0;
  for (const { _id } of ids) {
    // One at a time: a restore check is not in a hurry, and the credentials of one bot are in memory at a time.
    const credentials = await loadCredentials({ connectionId: _id, encryptionKey });
    if (credentials !== null) opened += 1;
  }
  return { counts, keys: { total: ids.length, opened, notOpened: ids.length - opened } };
};
