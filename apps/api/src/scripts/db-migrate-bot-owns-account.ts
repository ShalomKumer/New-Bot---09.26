import 'dotenv/config';
import mongoose from 'mongoose';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { prepareDatabase } from '../platform/db/indexes.js';

/**
 * One-time move to "the sub-account lives inside the bot" (docs/bots-connections.md).
 *
 * Before it, an exchange account was its own document and a bot pointed at it. The two shapes
 * cannot be mixed: a bot without an embedded sub-account is invalid, and the new unique index on
 * the sub-account's exchange id cannot be built while such bots exist. This removes what is left
 * of the old shape and then builds the indexes:
 * - deletes every bot stored in the old shape (one with no embedded sub-account);
 * - drops the old `exchangeaccounts` collection, encrypted keys included - nothing reads it now;
 * - synchronises the indexes, which also drops the old "one bot per account id" index.
 *
 * It was written while no real user existed. It refuses to run in production: a production
 * database with old-shape bots in it would need their sub-accounts carried over, not deleted.
 *
 * Without `--yes` it only reports - which database it is connected to, and what it would delete -
 * and changes nothing: `NODE_ENV` says nothing about which cluster `MONGODB_URI` points at.
 */
const main = async (): Promise<void> => {
  const env = parseEnv(process.env);
  if (env.NODE_ENV === 'production') {
    throw new Error('Refusing to run in production: this migration deletes old-shape bots.');
  }
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  await connectToDatabase({ env, logger });
  const db = mongoose.connection.db;
  if (db === undefined) throw new Error('No database handle after connecting');

  const oldShape = { account: { $exists: false } };
  const oldBots = await db.collection('connections').countDocuments(oldShape);
  const legacy = await db.listCollections({ name: 'exchangeaccounts' }).toArray();
  const oldAccounts =
    legacy.length > 0 ? await db.collection('exchangeaccounts').countDocuments({}) : 0;

  console.warn(`Database: ${db.databaseName}`);
  console.warn(`Bots in the old shape: ${oldBots}`);
  console.warn(`Old exchange accounts (with their keys): ${oldAccounts}`);
  if (!process.argv.includes('--yes')) {
    console.warn('\nNothing changed. If this is the right database, run it again with --yes.');
    await disconnectFromDatabase();
    return;
  }

  const removed = await db.collection('connections').deleteMany(oldShape);
  console.warn(`Bots in the old shape removed: ${removed.deletedCount}`);

  if (legacy.length > 0) {
    await db.dropCollection('exchangeaccounts');
    console.warn('Old exchange accounts collection dropped.');
  } else {
    console.warn('No old exchange accounts collection to drop.');
  }

  console.warn('Synchronising indexes...');
  await prepareDatabase();
  const indexes = await db.collection('connections').indexes();
  for (const index of indexes) {
    const keys = Object.keys(index.key).join(', ');
    console.warn(`  - ${String(index.name)} (${keys})${index.unique === true ? ' [UNIQUE]' : ''}`);
  }

  console.warn('Done.');
  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
