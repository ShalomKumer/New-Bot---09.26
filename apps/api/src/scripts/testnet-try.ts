import 'dotenv/config';
import { parseArgs } from 'node:util';
import { createBinanceAdapter } from '../exchanges/binance/binance-adapter.js';
import { SYMBOL_SHAPE } from '../exchanges/binance/binance-symbol-rules.js';
import { parseEnv } from '../platform/env.js';
import { isDecimalString } from '../platform/money/decimal.js';
import { runTestnetTrial } from './testnet-trial.js';

/**
 * Walks the Binance adapter against the real TESTNET with a key the user made at https://testnet.binance.vision: the key is checked,
 * the symbol's rules and the balance are read, a small market buy is made and asked for by our id, and everything held is sold. Play
 * money only. The key is read from the environment (`TESTNET_API_KEY`, `TESTNET_API_SECRET`), never from an argument; the script
 * refuses to run unless `BINANCE_NETWORK=testnet`, and it never prints a key, a secret or the exchange's own text.
 *
 *   pnpm testnet:try -- --symbol ADAUSDT --spend 6
 *
 * Exit code 0: it went through. 2: the testnet or the account was not ready (a reset, no dollars) - not a failure of the adapter. 1: it failed.
 */
const main = async (): Promise<number> => {
  const env = parseEnv(process.env);
  if (env.BINANCE_NETWORK !== 'testnet') {
    console.error(
      'Set BINANCE_NETWORK=testnet first: this script talks to the Binance testnet only.',
    );
    return 2;
  }
  if (env.NODE_ENV === 'production') {
    console.error('This script does not run in production.');
    return 2;
  }

  const args = process.argv.slice(2)[0] === '--' ? process.argv.slice(3) : process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: { symbol: { type: 'string' }, spend: { type: 'string' } },
    strict: true,
    allowPositionals: false,
  });
  const symbol = values.symbol ?? 'ADAUSDT';
  const spend = values.spend ?? '6';
  if (!SYMBOL_SHAPE.test(symbol) || !isDecimalString(spend)) {
    console.error('Usage: pnpm testnet:try -- --symbol ADAUSDT --spend 6');
    return 2;
  }

  const apiKey = process.env['TESTNET_API_KEY'] ?? '';
  const apiSecret = process.env['TESTNET_API_SECRET'] ?? '';
  if (apiKey === '' || apiSecret === '') {
    console.error(
      'Set TESTNET_API_KEY and TESTNET_API_SECRET (a key made at https://testnet.binance.vision) in the environment.',
    );
    return 2;
  }

  const result = await runTestnetTrial({
    adapter: createBinanceAdapter(),
    credentials: { apiKey, apiSecret },
    symbol,
    quoteAmount: spend,
    log: (line) => console.warn(line),
  });
  if (result.outcome === 'done') {
    console.warn('Done.');
    return 0;
  }
  console.error(
    result.outcome === 'not_ready'
      ? `Not ready: ${result.reason ?? ''}`
      : `Failed: ${result.reason ?? ''}`,
  );
  return result.outcome === 'not_ready' ? 2 : 1;
};

main().then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    // Nothing of the error is printed: it could hold what the exchange said.
    console.error('The walk stopped on an error.');
    process.exitCode = 1;
  },
);
