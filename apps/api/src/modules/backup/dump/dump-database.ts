import type { mongo } from 'mongoose';
import { documentLine, endLine, headerLine } from '../copy-format.js';

/** The collections of a database that belong in a copy: real collections, not views and not MongoDB's own `system.*`. */
export const collectionsToCopy = async (db: mongo.Db): Promise<string[]> => {
  const all = await db.listCollections({}, { nameOnly: false }).toArray();
  return all
    .filter((entry) => entry.type === 'collection' && !entry.name.startsWith('system.'))
    .map((entry) => entry.name)
    .sort();
};

/**
 * Reads the whole database as the lines of a copy (copy-format.ts): a header, every document of every collection (in the order of its `_id`,
 * a batch at a time), and a last line with the count of each collection. It goes through the driver and not the models, so a collection no
 * model knows about is copied too. The reading is not one instant: a collection is read after the one before it, so the copy is as of the
 * minute it took, not of a moment - docs/database.md says what that means for a restore.
 */
export async function* dumpDatabase({
  db,
  now,
}: {
  readonly db: mongo.Db;
  readonly now: () => Date;
}): AsyncGenerator<string> {
  yield headerLine(now(), db.databaseName);
  const counts: Record<string, number> = {};
  for (const name of await collectionsToCopy(db)) {
    counts[name] = 0;
    // `promoteValues: false` keeps every number as the BSON type it is stored as (an Int32, a Double, a Long): promoted to plain JS
    // numbers, a Double of 5 would be written back as an Int32 of 5.
    const cursor = db
      .collection(name)
      .find({}, { sort: { _id: 1 }, batchSize: 500, promoteValues: false });
    try {
      for await (const document of cursor) {
        counts[name] = (counts[name] ?? 0) + 1;
        yield documentLine(name, document);
      }
    } finally {
      await cursor.close();
    }
  }
  yield endLine(counts);
}
