import type { mongo } from 'mongoose';
import { RESTORE_BATCH_SIZE } from '../backup.constants.js';
import { BackupError } from '../backup.errors.js';
import { parseLine, type CopyHeader } from '../copy-format.js';
import { collectionsToCopy } from '../dump/dump-database.js';

/** What a restore (or a look at a copy) found: when the copy was made, and how many documents each collection gave, loaded or left out. */
export interface RestoreReport {
  readonly header: CopyHeader;
  readonly loaded: Readonly<Record<string, number>>;
  readonly left: Readonly<Record<string, number>>;
}

/** Stops with `target-not-empty` unless the database holds no document at all: a restore only ever fills a database nobody has used. */
export const assertTargetEmpty = async (db: mongo.Db): Promise<void> => {
  for (const name of await collectionsToCopy(db)) {
    if ((await db.collection(name).countDocuments({}, { limit: 1 })) > 0) {
      throw new BackupError(
        'target-not-empty',
        'The database already holds documents: a copy is only loaded into an empty one',
      );
    }
  }
};

/**
 * Reads the lines of a copy and gives back what they hold, loading nothing: the first pass of a restore, so a copy that is cut short or
 * damaged is found before a single document is written. Counts what it read per collection and checks them against the last line.
 */
export const inspectCopy = async (
  lines: AsyncIterable<string>,
): Promise<{ header: CopyHeader; counts: Readonly<Record<string, number>> }> => {
  let header: CopyHeader | null = null;
  const seen: Record<string, number> = {};
  for await (const text of lines) {
    const line = parseLine(text);
    if (line.kind === 'header') {
      if (header !== null) throw new BackupError('bad-line', 'The copy has two first lines');
      header = line.header;
    } else if (header === null) {
      throw new BackupError('unknown-format', 'The copy does not start with its first line');
    } else if (line.kind === 'document') {
      seen[line.collection] = (seen[line.collection] ?? 0) + 1;
    } else {
      const names = new Set([...Object.keys(seen), ...Object.keys(line.counts)]);
      for (const name of names) {
        if ((seen[name] ?? 0) !== (line.counts[name] ?? 0)) {
          throw new BackupError(
            'counts-differ',
            'The copy holds other counts than its last line says',
          );
        }
      }
      return { header, counts: seen };
    }
  }
  throw new BackupError('truncated', 'The copy ends before its last line: it was cut short');
};

/**
 * Loads a copy into an EMPTY database, collection by collection in batches of `RESTORE_BATCH_SIZE`, leaving out the collections in `leave`
 * (they are counted, not written). The copy's own counts are checked at its last line. It builds no index: `pnpm db:indexes` does, and
 * production refuses to start without them. A restore that stops half way leaves a half-filled database: drop it and start again.
 */
export const restoreDatabase = async ({
  lines,
  db,
  leave,
}: {
  readonly lines: AsyncIterable<string>;
  readonly db: mongo.Db;
  readonly leave: ReadonlySet<string>;
}): Promise<RestoreReport> => {
  await assertTargetEmpty(db);
  let header: CopyHeader | null = null;
  const loaded: Record<string, number> = {};
  const left: Record<string, number> = {};
  const seen: Record<string, number> = {};
  let batchCollection: string | null = null;
  let batch: mongo.Document[] = [];

  const flush = async (): Promise<void> => {
    if (batchCollection !== null && batch.length > 0) {
      await db.collection(batchCollection).insertMany(batch, { ordered: true });
      loaded[batchCollection] = (loaded[batchCollection] ?? 0) + batch.length;
    }
    batch = [];
  };

  for await (const text of lines) {
    const line = parseLine(text);
    if (line.kind === 'header') {
      header = line.header;
    } else if (header === null) {
      throw new BackupError('unknown-format', 'The copy does not start with its first line');
    } else if (line.kind === 'document') {
      seen[line.collection] = (seen[line.collection] ?? 0) + 1;
      if (leave.has(line.collection)) {
        left[line.collection] = (left[line.collection] ?? 0) + 1;
        continue;
      }
      if (batchCollection !== line.collection || batch.length >= RESTORE_BATCH_SIZE) {
        await flush();
        batchCollection = line.collection;
      }
      batch.push(line.document);
    } else {
      await flush();
      for (const name of new Set([...Object.keys(seen), ...Object.keys(line.counts)])) {
        if ((seen[name] ?? 0) !== (line.counts[name] ?? 0)) {
          throw new BackupError(
            'counts-differ',
            'The copy holds other counts than its last line says',
          );
        }
      }
      return { header, loaded, left };
    }
  }
  throw new BackupError('truncated', 'The copy ends before its last line: it was cut short');
};
