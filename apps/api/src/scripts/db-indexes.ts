import 'dotenv/config';
import { backfillMessageActivity } from '../modules/contact/backfill-message-activity.js';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { describeIndexes, prepareDatabase } from '../platform/db/indexes.js';

/**
 * Create every index the models declare, then print what exists.
 *
 * This is a required deployment step, not a convenience. The unique indexes are
 * what physically prevent two bots sharing one sub-account balance and what
 * prevents a retried fan-out from trading twice. Without them the application
 * still runs - it is just no longer safe - and in production the server and the
 * worker refuse to start until they exist (`assertIndexesAtBoot`).
 */
const main = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  await connectToDatabase({ env, logger });

  console.warn('Synchronising indexes...\n');
  const networkBackfill = await prepareDatabase();
  // Rows from before a network was named on them are the testnet's (written before the unique index of a sub-account is made).
  console.warn(
    `Given the network they were on (testnet): bots ${String(networkBackfill.connections)}, orders ${String(networkBackfill.orders)}, proposals ${String(networkBackfill.proposals)}\n`,
  );

  // The conversation with the client orders messages by the time of their last message: rows from before it get theirs.
  const backfilled = await backfillMessageActivity();
  console.warn(`Messages given the time of their last message: ${String(backfilled)}\n`);

  for (const line of await describeIndexes()) console.warn(line);

  console.warn('Done.');
  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
