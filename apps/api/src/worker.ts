import 'dotenv/config';
import { hostname } from 'node:os';
import { createExchangeAdapterRegistry } from './exchanges/adapter.js';
import { configuredExchangeAdapters } from './exchanges/configured-adapters.js';
import { createAuditService } from './modules/audit/audit.service.js';
import { createRealMoneyGate } from './modules/connections/network/real-money-gate.js';
import { createKeyRejectedNotice } from './modules/engine/account-monitor/notify-key-rejected.js';
import { runAccountMonitor } from './modules/engine/account-monitor/run-account-monitor.js';
import { MONITOR_TICK_MS } from './modules/engine/engine.constants.js';
import { createEngineLoop, runTick } from './modules/engine/worker-loop.js';
import { loadEncryptionKey } from './platform/crypto/secret-box.js';
import { connectToDatabase, disconnectFromDatabase } from './platform/db/connection.js';
import { assertIndexesAtBoot } from './platform/db/indexes.js';
import './platform/db/models.js';
import { parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';
import { createLetterMailer } from './platform/mail/letter/letter-mailer.js';
import { resolveMailer } from './platform/mail/resolve-mailer.js';

/**
 * Entry point for the background worker (docs/engine.md, ADR-3): its own process, separate from the API, so that a heavy fan-out never
 * slows the website and a crash in one does not take down the other. It claims signals, fans each out into one order per bot that may trade
 * it, and sends the orders that are due - on the exchanges this deployment has switched on (`BINANCE_NETWORK`). One instance runs.
 *
 * It also runs the account monitor (docs/engine.md, "The account monitor") in a loop of its own, so a slow check of a key never makes a signal
 * or an order wait; both loops stop together, each after the step it is in.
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

  const now = (): Date => new Date();
  // The mail about a bot stopped for its key: the same mailer and the same letter as the site's (docs/design/emails.md).
  const notifyKeyRejected = createKeyRejectedNotice({
    logger,
    mailer: createLetterMailer({
      mailer: resolveMailer({ env, logger }),
      webAppUrl: env.WEB_APP_URL,
    }),
    webAppUrl: env.WEB_APP_URL,
    now,
  });
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);
  const deps = {
    adapters,
    encryptionKey,
    logger,
    audit,
    realMoney: createRealMoneyGate({ ownerId: env.REAL_MONEY_OWNER_ID }),
    workerId: `${hostname()}-${String(process.pid)}`,
    now,
    notifyKeyRejected,
  };
  const loop = createEngineLoop({ tick: () => runTick(deps), logger });
  loop.start();
  const monitorLoop = createEngineLoop({
    tick: () =>
      runAccountMonitor({ adapters, encryptionKey, logger, audit, now, notifyKeyRejected }),
    intervalMs: MONITOR_TICK_MS,
    logger,
  });
  monitorLoop.start();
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
        await Promise.all([loop.stop(), monitorLoop.stop()]);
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
