import 'dotenv/config';
import { parseArgs } from 'node:util';
import { createAuditService } from '../modules/audit/audit.service.js';
import {
  developmentOnlyProblem,
  markBotAuto,
  type MarkResult,
} from '../modules/engine/dev-tools/mark-bot-auto.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';

const MESSAGES: Readonly<Record<MarkResult, string>> = {
  marked: 'The bot is now automatic. The worker will trade it on the testnet.',
  already_auto: 'The bot is already automatic. Nothing changed.',
  user_not_found: 'No account has that address.',
  strategy_not_found: 'No strategy has that key.',
  bot_not_found: 'That person has no bot on that strategy: start one on the site first.',
  real_money_bot:
    'That bot trades on the REAL exchange. This script skips the password and the code, and is for the testnet only: use the site.',
};

/**
 * Development only: makes one person's bot on one strategy automatic, so the worker can trade it on the testnet.
 *
 *   pnpm bot:auto -- --email you@example.com --strategy ichimoku-ada-usdt-4h
 *
 * Refuses to run in production, and on any machine that is not on the Binance testnet. Exit code 0: done. 2: refused or nothing to do.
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
    options: { email: { type: 'string' }, strategy: { type: 'string' } },
    strict: true,
    allowPositionals: false,
  });
  if (values.email === undefined || values.strategy === undefined) {
    console.error('Usage: pnpm bot:auto -- --email <address> --strategy <key>');
    return 2;
  }

  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });
  await connectToDatabase({ env, logger });
  try {
    const result = await markBotAuto({
      email: values.email,
      strategyKey: values.strategy,
      audit: createAuditService(logger),
    });
    console.warn(MESSAGES[result]);
    return result === 'marked' || result === 'already_auto' ? 0 : 2;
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
