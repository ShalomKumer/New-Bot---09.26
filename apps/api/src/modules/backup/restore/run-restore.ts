import type { mongo } from 'mongoose';
import { linesOf } from '../seal/streams.js';
import { openCopy } from '../seal/seal-copy.js';
import { notRestoredCollections } from './not-restored.js';
import {
  assertTargetEmpty,
  inspectCopy,
  restoreDatabase,
  type RestoreReport,
} from './restore-database.js';

/** What a restore reports: the copy's moment and database, and for every collection how many documents were loaded or left out. */
export interface RestoreRun extends RestoreReport {
  /** What the first pass counted per collection, before anything was written. */
  readonly inspected: Readonly<Record<string, number>>;
}

/**
 * The whole restore, in the order that keeps a bad copy from doing harm: the target must be empty; the copy is opened and read to its last
 * line once, writing nothing (a wrong key, a changed or cut-short copy and wrong counts all stop here); only then is it opened again and
 * loaded, leaving out the sign-ins and single-use links (`not-restored.ts`). The caller then runs `pnpm db:indexes` and `pnpm restore:check`.
 */
export const runRestore = async ({
  sealed,
  identity,
  db,
}: {
  readonly sealed: Uint8Array;
  readonly identity: string;
  readonly db: mongo.Db;
}): Promise<RestoreRun> => {
  await assertTargetEmpty(db);
  const { counts } = await inspectCopy(linesOf(await openCopy({ sealed, identity })));
  const report = await restoreDatabase({
    lines: linesOf(await openCopy({ sealed, identity })),
    db,
    leave: notRestoredCollections(),
  });
  return { ...report, inspected: counts };
};
