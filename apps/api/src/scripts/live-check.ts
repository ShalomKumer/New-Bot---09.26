import 'dotenv/config';
import { parseArgs } from 'node:util';
import { createBinanceAdapter } from '../exchanges/binance/binance-adapter.js';
import { createBinanceHttp } from '../exchanges/binance/binance-http.js';
import { readKeyRestrictions } from '../exchanges/binance/binance-key-restrictions.js';
import { SYMBOL_SHAPE } from '../exchanges/binance/binance-symbol-rules.js';
import { parseEnv } from '../platform/env.js';
import { reportLiveKey } from './live-key-report.js';

/**
 * A look at the owner's REAL Binance key, run ON THE SERVER (the key is locked to its address, so from anywhere else the exchange does not
 * answer): what the site would make of it, and what a bot would find in the account. It asks and never sends - no order, no transfer.
 *
 *   deploy/compose.sh run --rm --no-deps -T -e LIVE_CHECK_API_KEY -e LIVE_CHECK_API_SECRET api \
 *     node apps/api/dist/scripts/live-check.js --symbol ADAUSDT
 *
 * The key is read from the environment, never from an argument. It refuses to run unless the server has the real exchange switched on
 * (`BINANCE_MAINNET=true`, production only), and it prints no key, no secret and no text of the exchange's.
 * Exit code 0: the site would keep the key. 2: it would refuse it, or the script was not set up. 1: the exchange could not be asked.
 */
const main = async (): Promise<number> => {
  const env = parseEnv(process.env);
  if (!env.BINANCE_MAINNET) {
    console.error(
      'The real exchange is not switched on here (BINANCE_MAINNET=true, production only).',
    );
    return 2;
  }

  const args = process.argv.slice(2)[0] === '--' ? process.argv.slice(3) : process.argv.slice(2);
  const { values } = parseArgs({
    args,
    options: { symbol: { type: 'string' } },
    strict: true,
    allowPositionals: false,
  });
  const symbol = values.symbol ?? 'BTCUSDT';
  if (!SYMBOL_SHAPE.test(symbol)) {
    console.error('Usage: node apps/api/dist/scripts/live-check.js --symbol ADAUSDT');
    return 2;
  }

  const apiKey = process.env['LIVE_CHECK_API_KEY'] ?? '';
  const apiSecret = process.env['LIVE_CHECK_API_SECRET'] ?? '';
  if (apiKey === '' || apiSecret === '') {
    console.error(
      'Set LIVE_CHECK_API_KEY and LIVE_CHECK_API_SECRET in the environment of the command.',
    );
    return 2;
  }
  const credentials = { apiKey, apiSecret };

  const http = createBinanceHttp({ network: 'mainnet' });
  const result = await reportLiveKey({
    adapter: createBinanceAdapter({ network: 'mainnet' }),
    readRestrictions: () => readKeyRestrictions(http, credentials, AbortSignal.timeout(10_000)),
    credentials,
    symbol,
    log: (line) => console.warn(line),
  });
  if (result.outcome === 'would_keep') return 0;
  return result.outcome === 'would_refuse' ? 2 : 1;
};

main().then(
  (code) => {
    process.exitCode = code;
  },
  () => {
    // Nothing of the error is printed: it could hold what the exchange said.
    console.error('The look at the key stopped on an error.');
    process.exitCode = 1;
  },
);
