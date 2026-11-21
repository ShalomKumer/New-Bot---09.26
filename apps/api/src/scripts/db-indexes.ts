import 'dotenv/config';
import mongoose from 'mongoose';
import { backfillMessageActivity } from '../modules/contact/backfill-message-activity.js';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import {
  connectToDatabase,
  disconnectFromDatabase,
  syncIndexes,
} from '../platform/db/connection.js';

/**
 * Create every index the models declare, then print what exists.
 *
 * This is a required deployment step, not a convenience. The unique indexes are
 * what physically prevent two bots sharing one sub-account balance and what
 * prevents a retried fan-out from trading twice. Without them the application
 * still runs - it is just no longer safe.
 */
const main = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  await connectToDatabase({ env, logger });

  console.warn('Synchronising indexes...\n');
  await syncIndexes();

  // The conversation with the client orders messages by the time of their last message: rows from before it get theirs.
  const backfilled = await backfillMessageActivity();
  console.warn(`Messages given the time of their last message: ${String(backfilled)}\n`);

  for (const [name, model] of Object.entries(mongoose.models)) {
    const indexes = await model.listIndexes();
    console.warn(`${name}:`);
    for (const index of indexes) {
      const keys = Object.entries(index.key)
        .map(([field, direction]) => `${field}:${String(direction)}`)
        .join(', ');
      const flags = [
        index.unique === true ? 'UNIQUE' : null,
        index.sparse === true ? 'sparse' : null,
      ]
        .filter((flag) => flag !== null)
        .join(' ');
      console.warn(`  - ${String(index.name)} (${keys})${flags ? ` [${flags}]` : ''}`);
    }
    console.warn('');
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
