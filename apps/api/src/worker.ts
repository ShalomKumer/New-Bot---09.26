import 'dotenv/config';
import { hostname } from 'node:os';
import mongoose from 'mongoose';
import { createExchangeAdapterRegistry } from './exchanges/adapter.js';
import { configuredExchangeAdapters } from './exchanges/configured-adapters.js';
import { createAuditService } from './modules/audit/audit.service.js';
import { BACKUP_TICK_MS } from './modules/backup/backup.constants.js';
import { createBackupTick } from './modules/backup/run/backup-tick.js';
import { createS3CopyStore } from './modules/backup/store/put-copy.js';
import { createRealMoneyGate } from './modules/connections/network/real-money-gate.js';
import { createKeyRejectedNotice } from './modules/engine/account-monitor/notify-key-rejected.js';
import { runAccountMonitor } from './modules/engine/account-monitor/run-account-monitor.js';
import { runBalanceReader } from './modules/engine/balance-reader/run-balance-reader.js';
import { MAIL_TICK_MS } from './modules/mail-outbox/outbox.constants.js';
import { sendDueMails } from './modules/mail-outbox/send-due-mails.js';
import { BALANCE_TICK_MS, MONITOR_TICK_MS } from './modules/engine/engine.constants.js';
import { createEngineLoop, runTick } from './modules/engine/worker-loop.js';
import { beating, createBeat } from './modules/ops/heartbeat/beat.js';
import { writeHealthFile } from './modules/ops/heartbeat/health-file.js';
import { loadEncryptionKey } from './platform/crypto/secret-box.js';
import { connectToDatabase, disconnectFromDatabase } from './platform/db/connection.js';
import { assertIndexesAtBoot } from './platform/db/indexes.js';
import './platform/db/models.js';
import { backupSettings, parseEnv } from './platform/env.js';
import { createLogger } from './platform/logger.js';
import { createLetterMailer } from './platform/mail/letter/letter-mailer.js';
import { resolveMailer } from './platform/mail/resolve-mailer.js';

/**
 * Entry point for the background worker (docs/engine.md, ADR-3): its own process, separate from the API, so that a heavy fan-out never
 * slows the website and a crash in one does not take down the other. It claims signals, fans each out into one order per bot that may trade
 * it, and sends the orders that are due - on the exchanges this deployment has switched on (`BINANCE_NETWORK`). One instance runs.
 *
 * It also runs the account monitor (docs/engine.md, "The account monitor") in a loop of its own, so a slow check of a key never makes a signal
 * or an order wait, and the outbox of the engine's mails (ADR-8) in a third: the mails are written to the database by whoever changed something,
 * and only this loop talks to the mail provider, and, in a loop of its own, the daily copy of the database (docs/database.md, "Backups"). The loops stop
 * together, each after the step it is in.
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

  if (env.BINANCE_MAINNET) {
    // The worker is the one that SENDS, and it reads the switch once, at boot, like the API: said here too, so that an operator who recreated
    // only one of the two processes can see in the logs which one still holds the old value (docs/deploy.md, 11b, the kill switch).
    logger.warn(
      { open: env.REAL_MONEY_OPEN },
      env.REAL_MONEY_OPEN
        ? 'The REAL Binance exchange is switched on and OPEN: orders of the real market are sent for people with two-factor on'
        : 'The REAL Binance exchange is switched on but CLOSED (REAL_MONEY_OPEN is off): no order of the real market is sent',
    );
  }

  const now = (): Date => new Date();
  // The mails of the engine leave from here and only from here: the same mailer and the same letter as the site's (docs/design/emails.md).
  const letters = createLetterMailer({
    mailer: resolveMailer({ env, logger }),
    webAppUrl: env.WEB_APP_URL,
  });
  // A bot stopped for its key: its owner's mail is put in the outbox, which the third loop below empties.
  const notifyKeyRejected = createKeyRejectedNotice({ logger });
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
  const audit = createAuditService(logger);
  const deps = {
    adapters,
    encryptionKey,
    logger,
    audit,
    realMoney: createRealMoneyGate({ open: env.REAL_MONEY_OPEN }),
    workerId: `${hostname()}-${String(process.pid)}`,
    now,
    notifyKeyRejected,
  };
  // Each loop says it finished a pass (docs/deploy.md, "Monitoring"): the API's watch reads it, and the engine's also keeps the file the
  // container's health check reads.
  const loop = createEngineLoop({
    tick: beating(
      () => runTick(deps),
      createBeat({ loop: 'engine', logger, now, alsoWrite: writeHealthFile }),
    ),
    logger,
  });
  loop.start();
  const monitorLoop = createEngineLoop({
    tick: beating(
      () => runAccountMonitor({ adapters, encryptionKey, logger, audit, now, notifyKeyRejected }),
      createBeat({ loop: 'account_monitor', logger, now }),
    ),
    intervalMs: MONITOR_TICK_MS,
    logger,
  });
  monitorLoop.start();
  // The balance of each bot's sub-account, read after its orders and once a day (ADR-13): a loop of its own, so no order waits for a reading.
  const balanceLoop = createEngineLoop({
    tick: beating(
      () => runBalanceReader({ adapters, encryptionKey, logger, now }),
      createBeat({ loop: 'balance', logger, now }),
    ),
    intervalMs: BALANCE_TICK_MS,
    logger,
  });
  balanceLoop.start();
  const mailLoop = createEngineLoop({
    tick: beating(
      () => sendDueMails({ mailer: letters, logger, webAppUrl: env.WEB_APP_URL, now }),
      createBeat({ loop: 'mail', logger, now }),
    ),
    intervalMs: MAIL_TICK_MS,
    logger,
  });
  mailLoop.start();
  // The daily second copy of the database (docs/database.md, "Backups"), sealed to the owner's public key and put into the bucket. Its pulse is
  // written by the tick itself after a copy reached the bucket, so it is not wrapped in `beating`. Production refuses to boot without the settings.
  const backup = backupSettings(env);
  const database = mongoose.connection.db;
  let backupLoop: ReturnType<typeof createEngineLoop> | null = null;
  if (backup !== null && database !== undefined) {
    backupLoop = createEngineLoop({
      tick: createBackupTick({
        db: database,
        settings: backup,
        store: createS3CopyStore({ settings: backup }),
        logger,
        now,
      }),
      intervalMs: BACKUP_TICK_MS,
      logger,
    });
    backupLoop.start();
  } else {
    logger.warn('No second copy of the database is configured (BACKUP_*): none is made');
  }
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
        await Promise.all([
          loop.stop(),
          monitorLoop.stop(),
          balanceLoop.stop(),
          mailLoop.stop(),
          backupLoop?.stop(),
        ]);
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
