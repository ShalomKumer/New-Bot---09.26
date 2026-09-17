import 'dotenv/config';
import { parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';
import { connectToDatabase, disconnectFromDatabase } from './platform/db/connection.js';

/**
 * Entry point for the background signal worker.
 *
 * It runs as its own process, separate from the API, so that a heavy fan-out
 * never slows down the website and a crash in one does not take down the other.
 * The claim/execute/retry loop is built in a later step.
 */
const start = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const logger = createLogger(env).child({ process: 'worker' });

  await connectToDatabase({ env, logger });
  logger.info({ nodeEnv: env.NODE_ENV }, 'Worker started');

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Worker shutting down');

    void (async () => {
      // A future signal loop finishes its current claim here before exiting, so
      // a shutdown never abandons a half-executed fan-out.
      try {
        await disconnectFromDatabase();
      } catch (error) {
        logger.error({ err: error }, 'Error while closing database connection');
      }
      process.exit(0);
    })();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
