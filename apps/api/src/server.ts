import 'dotenv/config';
import { createApp } from './app.js';
import { configuredExchangeAdapters } from './exchanges/configured-adapters.js';
import { startOpsWatch } from './modules/ops/start-ops-watch.js';
import { parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';
import {
  connectToDatabase,
  disconnectFromDatabase,
  isDatabaseConnected,
} from './platform/db/connection.js';
import { assertIndexesAtBoot } from './platform/db/indexes.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Boots the API: validates the environment, connects to the database, then listens, and ends cleanly on a signal. */
const start = async (): Promise<void> => {
  // Throws and stops the process if anything is missing or malformed.
  const env = parseEnv(process.env);
  const logger = createLogger(env);

  // Connect before listening: a process that accepts trading requests it
  // cannot persist is worse than one that is briefly unavailable.
  await connectToDatabase({ env, logger });
  // The unique indexes are what keeps a signal and an order written once: a server without them does not accept a request.
  await assertIndexesAtBoot({ env, logger });

  if (env.NODE_ENV === 'production' && env.BINANCE_NETWORK !== undefined) {
    // Said on every start, so nobody reading the log of a public server takes its orders for real ones.
    logger.warn(
      { binanceNetwork: env.BINANCE_NETWORK },
      env.BINANCE_MAINNET
        ? 'This public server serves the Binance TESTNET (play money) to whoever does not ask for the real exchange'
        : 'This public server trades on the Binance TESTNET: play money only',
    );
  }
  if (env.BINANCE_MAINNET) {
    // Said just as loudly the other way: real money is switched on. Whether anyone may use it is `REAL_MONEY_OPEN` (off: nobody).
    const open = env.REAL_MONEY_OPEN;
    logger.warn(
      { open },
      open
        ? 'The REAL Binance exchange is switched on and OPEN: every person with two-factor on may trade real money'
        : 'The REAL Binance exchange is switched on but CLOSED (REAL_MONEY_OPEN is off): nobody may trade real money',
    );
  }
  const exchangeAdapters = configuredExchangeAdapters(env);
  logger.info(
    {
      exchanges: exchangeAdapters.map((adapter) => adapter.id),
      binanceNetwork: env.BINANCE_NETWORK,
    },
    'Exchange adapters enabled',
  );

  const app = createApp({ env, logger, isDatabaseConnected, exchangeAdapters });

  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, nodeEnv: env.NODE_ENV }, 'API listening');
  });

  // The monitoring looks from here: the worker is one of the things it watches.
  const opsWatch = startOpsWatch({ env, logger, adapters: exchangeAdapters });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down');

    const forceExit = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    // Stop accepting new requests, let in-flight ones finish, then close the DB.
    server.close((closeError) => {
      void (async () => {
        if (closeError) {
          logger.error({ err: closeError }, 'Error while closing server');
        }
        try {
          // The look in progress finishes before the database goes away.
          await opsWatch.stop();
          await disconnectFromDatabase();
        } catch (error) {
          logger.error({ err: error }, 'Error while closing database connection');
        }
        logger.info('Shutdown complete');
        process.exit(closeError ? 1 : 0);
      })();
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // A trading process must never keep running in an unknown state.
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    process.exit(1);
  });
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled rejection');
    process.exit(1);
  });
};

start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
