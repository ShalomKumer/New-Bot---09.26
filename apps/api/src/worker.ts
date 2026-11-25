import 'dotenv/config';
import { hostname } from 'node:os';
import { createExchangeAdapterRegistry } from './exchanges/adapter.js';
import { configuredExchangeAdapters } from './exchanges/configured-adapters.js';
import { createAuditService } from './modules/audit/audit.service.js';
import { createRealMoneyGate } from './modules/connections/network/real-money-gate.js';
import { createEngineLoop, runTick } from './modules/engine/worker-loop.js';
import { loadEncryptionKey } from './platform/crypto/secret-box.js';
import { connectToDatabase, disconnectFromDatabase } from './platform/db/connection.js';
import { assertIndexesAtBoot } from './platform/db/indexes.js';
import './platform/db/models.js';
import { parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';

/**
 * Entry point for the background worker (docs/engine.md, ADR-3): its own process, separate from the API, so that a heavy fan-out never
 * slows the website and a crash in one does not take down the other. It claims signals, fans each out into one order per bot that may trade
 * it, and sends the orders that are due - on the exchanges this deployment has switched on (`BINANCE_NETWORK`). One instance runs.
 */
const start = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const logger = createLogger(env).child({ process: 'worker' });

  await connectToDatabase({ env, logger });
  // The worker is the one that writes the orders: without the unique indexes it would be the one to trade twice.
  await assertIndexesAtBoot({ env, logger });
  const configured = configuredExchangeAdapters(env);
  const adapters = createExchangeAdapterRegistry(configured);
  if (env.BINANCE_NETWORK === undefined && !env.BINANCE_MAINNET) {
    logger.warn(
      'No exchange is switched on (BINANCE_NETWORK, BINANCE_MAINNET): signals are fanned out, but no order is sent',
    );
  }

  const deps = {
    adapters,
    encryptionKey: loadEncryptionKey(env.ENCRYPTION_KEY),
    logger,
    audit: createAuditService(logger),
    realMoney: createRealMoneyGate({ ownerId: env.REAL_MONEY_OWNER_ID }),
    workerId: `${hostname()}-${String(process.pid)}`,
    now: () => new Date(),
  };
  const loop = createEngineLoop({ tick: () => runTick(deps), logger });
  loop.start();
  logger.info(
    {
      nodeEnv: env.NODE_ENV,
      markets: configured.map((adapter) => adapter.network),
    },
    'Worker started',
  );

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Worker shutting down');

    void (async () => {
      try {
        // The step in progress finishes first, so a shutdown never abandons a half-done send.
        await loop.stop();
        await disconnectFromDatabase();
      } catch (error) {
        logger.error(
          { error: error instanceof Error ? error.name : 'unknown' },
          'Error while shutting the worker down',
        );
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
