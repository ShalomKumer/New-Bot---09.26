import 'dotenv/config';
import { parseArgs } from 'node:util';
import { createAuditService } from '../modules/audit/audit.service.js';
import {
  clearTestBots,
  planClearTestBots,
  type ClearReport,
} from '../modules/engine/dev-tools/clear-test-bots.js';
import { developmentOnlyProblem } from '../modules/engine/dev-tools/mark-bot-auto.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';

const describeReport = (report: ClearReport): string[] => [
  `Bots with no mode: ${String(report.bots.length)}`,
  ...report.bots.map(
    (bot) =>
      `  - bot ${bot.id}, strategy ${bot.strategyKey ?? '(gone)'}, made ${bot.createdAt?.toISOString() ?? '(unknown)'}`,
  ),
  `Their orders: ${String(report.ordersOfThem)}`,
  `Orders from before the worker (no strategy on them): ${String(report.legacyOrders)}`,
  `Their proposals: ${String(report.proposalsOfThem)}`,
];

/**
 * Development only: deletes the test bots from before the choice of a mode existed (docs/engine.md, decision 5), with their orders.
 *
 *   pnpm bots:clear-test              shows what would be deleted, and deletes nothing
 *   pnpm bots:clear-test -- --confirm deletes it
 *
 * Refuses to run in production, and on any machine that is not on the Binance testnet. Exit code 0: done or shown. 2: refused.
 */
const main = async (): Promise<number> => {
  const env = parseEnv(process.env);
  const problem = developmentOnlyProblem(env);
  if (problem !== null) {
    console.error(
      problem === 'production'
        ? 'This script does not run in production.'
        : 'Set BINANCE_NETWORK=testnet first: this script is for the testnet only.',
    );
    return 2;
  }

  const args = process.argv.slice(2)[0] === '--' ? process.argv.slice(3) : process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: { confirm: { type: 'boolean', default: false } },
    strict: true,
    allowPositionals: false,
  });

  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });
  await connectToDatabase({ env, logger });
  try {
    if (values.confirm !== true) {
      for (const line of describeReport(await planClearTestBots())) console.warn(line);
      console.warn('\nNothing was deleted. Run again with --confirm to delete exactly this.');
      return 0;
    }
    const report = await clearTestBots({ audit: createAuditService(logger) });
    for (const line of describeReport(report)) console.warn(line);
    console.warn('\nDeleted.');
    return 0;
  } finally {
    await disconnectFromDatabase();
  }
};

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
