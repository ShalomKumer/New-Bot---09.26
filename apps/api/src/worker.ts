import 'dotenv/config';
import { parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';

/**
 * Entry point for the background signal worker.
 *
 * It runs as its own process, separate from the API, so that a heavy fan-out
 * never slows down the website and a crash in one does not take down the other.
 * The claim/execute/retry loop is built in a later step.
 */
const start = (): void => {
  const env = parseEnv(process.env);
  const logger = createLogger(env).child({ process: 'worker' });

  logger.info({ nodeEnv: env.NODE_ENV }, 'Worker started');

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'Worker shutting down');
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

try {
  start();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
