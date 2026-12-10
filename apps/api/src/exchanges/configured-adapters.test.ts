import { describe, expect, it } from 'vitest';
import { parseEnv } from '../platform/env.js';
import { TEST_BACKUP_SETTINGS } from '../test/backup-env.js';
import { createTestEnv } from '../test/helpers.js';
import { configuredExchangeAdapters } from './configured-adapters.js';

/** A public server as production asks for it: https everywhere, the number of proxies, the mail provider and the rest. */
const production = {
  NODE_ENV: 'production',
  CORS_ORIGINS: 'https://app.example.com',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/trading-test',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  JWT_SECRET: 'test-only-jwt-secret-that-is-at-least-32-chars-long',
  WEB_APP_URL: 'https://app.example.com',
  GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  GOOGLE_REDIRECT_URI: 'https://app.example.com/api/auth/google/callback',
  TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238,34.212.75.30,54.218.53.128,52.32.178.7',
  TRUST_PROXY_HOPS: '1',
  MAIL_FROM: 'no-reply@app.example.com',
  SES_REGION: 'eu-central-1',
  SES_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
  SES_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  // Cloudflare's published dummy pair for Turnstile: production asks for the bot check, and these open nothing.
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
  ...TEST_BACKUP_SETTINGS,
} satisfies NodeJS.ProcessEnv;

const marketsOf = (env: ReturnType<typeof parseEnv>) =>
  configuredExchangeAdapters(env).map((adapter) => `${adapter.id}:${adapter.network}`);

describe('configuredExchangeAdapters', () => {
  it('has no adapter until one is switched on', () => {
    expect(configuredExchangeAdapters(createTestEnv())).toEqual([]);
    expect(marketsOf(parseEnv(production))).toEqual([]);
  });

  it('switches Binance on for the testnet', () => {
    const adapters = configuredExchangeAdapters(createTestEnv({ BINANCE_NETWORK: 'testnet' }));

    expect(adapters.map((adapter) => `${adapter.id}:${adapter.network}`)).toEqual([
      'binance:testnet',
    ]);
  });

  it('switches the real market on by its own variable, and the testnet stays off unless its own is set', () => {
    expect(marketsOf(parseEnv({ ...production, BINANCE_MAINNET: 'true' }))).toEqual([
      'binance:mainnet',
    ]);
  });

  it('has both markets, each with its own adapter, when both are switched on', () => {
    expect(
      marketsOf(
        parseEnv({
          ...production,
          BINANCE_MAINNET: 'true',
          BINANCE_NETWORK: 'testnet',
          ALLOW_TESTNET_IN_PRODUCTION: 'true',
        }),
      ),
    ).toEqual(['binance:testnet', 'binance:mainnet']);
  });

  it('does not depend on the switch of real money: the adapter exists for asking, and whether anything may be SENT is the gate’s', () => {
    expect(
      marketsOf(parseEnv({ ...production, BINANCE_MAINNET: 'true', REAL_MONEY_OPEN: 'true' })),
    ).toEqual(['binance:mainnet']);
    expect(marketsOf(parseEnv({ ...production, BINANCE_MAINNET: 'true' }))).toEqual([
      'binance:mainnet',
    ]);
  });
});
