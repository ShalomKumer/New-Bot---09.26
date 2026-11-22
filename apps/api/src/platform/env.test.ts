import { describe, expect, it } from 'vitest';
import { EnvValidationError, googleOAuthConfig, parseEnv } from './env.js';

const valid = {
  CORS_ORIGINS: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/trading-test',
  ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  JWT_SECRET: 'test-only-jwt-secret-that-is-at-least-32-chars-long',
  WEB_APP_URL: 'http://localhost:5173',
} satisfies NodeJS.ProcessEnv;

const google = {
  GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
} satisfies NodeJS.ProcessEnv;

/** TradingView's published addresses, which production needs (docs/engine.md). */
const tradingView = {
  TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238,34.212.75.30,54.218.53.128,52.32.178.7',
} satisfies NodeJS.ProcessEnv;

describe('parseEnv', () => {
  it('applies safe defaults for optional settings', () => {
    const env = parseEnv({ ...valid });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('parses a list of allowed origins', () => {
    const env = parseEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com ',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('refuses to start without an origin allowlist', () => {
    // The old platform defaulted to allowing every origin. That must be impossible now.
    expect(() => parseEnv({})).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, CORS_ORIGINS: '' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, CORS_ORIGINS: '  ,  ,' })).toThrow(EnvValidationError);
  });

  it('rejects origins that are not real URLs', () => {
    expect(() => parseEnv({ ...valid, CORS_ORIGINS: 'not-a-url' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, CORS_ORIGINS: 'http://ok.com,nope' })).toThrow(
      EnvValidationError,
    );
  });

  it('requires a MongoDB connection string that looks like one', () => {
    expect(() => parseEnv({ ...valid, MONGODB_URI: undefined })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, MONGODB_URI: '' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, MONGODB_URI: 'postgres://localhost/db' })).toThrow(
      EnvValidationError,
    );
    expect(() => parseEnv({ ...valid, MONGODB_URI: 'localhost:27017' })).toThrow(
      EnvValidationError,
    );

    expect(parseEnv({ ...valid, MONGODB_URI: 'mongodb+srv://host/db' }).MONGODB_URI).toBe(
      'mongodb+srv://host/db',
    );
  });

  it('requires an encryption key of exactly the right size', () => {
    // A short key would silently weaken every stored exchange credential.
    expect(() => parseEnv({ ...valid, ENCRYPTION_KEY: undefined })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, ENCRYPTION_KEY: '' })).toThrow(EnvValidationError);
    expect(() =>
      parseEnv({ ...valid, ENCRYPTION_KEY: Buffer.alloc(16).toString('base64') }),
    ).toThrow(EnvValidationError);
    expect(() =>
      parseEnv({ ...valid, ENCRYPTION_KEY: Buffer.alloc(64).toString('base64') }),
    ).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, ENCRYPTION_KEY: 'not-base64-!!!' })).toThrow(
      EnvValidationError,
    );
  });

  it('rejects out-of-range and non-numeric ports', () => {
    expect(() => parseEnv({ ...valid, PORT: '0' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: '-1' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: '70000' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: '3000.5' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, PORT: 'abc' })).toThrow(EnvValidationError);
  });

  it('rejects an unknown NODE_ENV instead of guessing', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: 'staging' })).toThrow(EnvValidationError);
  });

  it('names the offending variable so the problem is findable', () => {
    try {
      parseEnv({ ...valid, NODE_ENV: 'staging' });
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as EnvValidationError).message).toContain('NODE_ENV');
    }
  });

  it('never echoes a rejected value, whatever kind of mistake it is', () => {
    // A bad env value is very often a secret (a pasted key, a connection string).
    // If it reached the error message it would land in crash logs forever.
    const secret = 'super-secret-value-do-not-log';
    const badInputs: NodeJS.ProcessEnv[] = [
      { ...valid, NODE_ENV: secret },
      { ...valid, LOG_LEVEL: secret },
      { ...valid, PORT: secret },
      { CORS_ORIGINS: secret },
      { CORS_ORIGINS: `http://ok.com,${secret}` },
      { ...valid, WEB_APP_URL: secret },
      { ...valid, WEB_APP_URL: `http://${secret}.example.com` },
      { ...valid, GOOGLE_CLIENT_ID: secret },
      { ...valid, ...google, GOOGLE_REDIRECT_URI: secret },
    ];

    for (const input of badInputs) {
      try {
        parseEnv(input);
        expect.unreachable(`should have rejected ${JSON.stringify(Object.keys(input))}`);
      } catch (error) {
        expect(error).toBeInstanceOf(EnvValidationError);
        const { message, issues } = error as EnvValidationError;
        expect(message).not.toContain(secret);
        for (const issue of issues) {
          expect(issue).not.toContain(secret);
        }
      }
    }
  });

  it('reports every problem at once, not just the first', () => {
    try {
      parseEnv({ NODE_ENV: 'staging', PORT: 'abc' });
      expect.unreachable('should have thrown');
    } catch (error) {
      const { issues } = error as EnvValidationError;
      expect(issues.length).toBeGreaterThanOrEqual(3);
      expect(issues.join('\n')).toContain('CORS_ORIGINS');
    }
  });

  it('requires the web app URL to be an allowlisted origin', () => {
    // The OAuth callback redirects here. If it could point anywhere, a bad
    // config would turn the login flow into an open redirect.
    expect(() => parseEnv({ ...valid, WEB_APP_URL: undefined })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, WEB_APP_URL: 'not-a-url' })).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...valid, WEB_APP_URL: 'https://evil.example.com' })).toThrow(
      /WEB_APP_URL/,
    );
    // Same origin, different path/port spelling is fine.
    expect(parseEnv({ ...valid, WEB_APP_URL: 'http://localhost:5173/app' }).WEB_APP_URL).toBe(
      'http://localhost:5173/app',
    );
    expect(() => parseEnv({ ...valid, WEB_APP_URL: 'http://localhost:5174' })).toThrow(
      EnvValidationError,
    );
  });

  it('treats the Google settings as all-or-nothing', () => {
    expect(googleOAuthConfig(parseEnv({ ...valid }))).toBeNull();
    expect(googleOAuthConfig(parseEnv({ ...valid, ...google }))).toEqual({
      clientId: google.GOOGLE_CLIENT_ID,
      clientSecret: google.GOOGLE_CLIENT_SECRET,
      redirectUri: google.GOOGLE_REDIRECT_URI,
    });

    for (const missing of Object.keys(google)) {
      const partial = { ...valid, ...google, [missing]: undefined };
      expect(() => parseEnv(partial), `missing ${missing}`).toThrow(new RegExp(missing));
    }
    expect(() => parseEnv({ ...valid, ...google, GOOGLE_REDIRECT_URI: 'callback' })).toThrow(
      EnvValidationError,
    );
    expect(() => parseEnv({ ...valid, ...google, GOOGLE_CLIENT_SECRET: '' })).toThrow(
      EnvValidationError,
    );
  });

  it('refuses to run in production without Google sign-in configured', () => {
    expect(() => parseEnv({ ...valid, ...tradingView, NODE_ENV: 'production' })).toThrow(
      /GOOGLE_CLIENT_ID/,
    );
    expect(parseEnv({ ...valid, ...google, ...tradingView, NODE_ENV: 'production' }).NODE_ENV).toBe(
      'production',
    );
  });

  it('keeps the TradingView address check off unless addresses are given', () => {
    expect(parseEnv({ ...valid }).TRADINGVIEW_WEBHOOK_IPS).toBeUndefined();
    expect(parseEnv({ ...valid, TRADINGVIEW_WEBHOOK_IPS: '' }).TRADINGVIEW_WEBHOOK_IPS).toEqual([]);
  });

  it('reads the TradingView addresses as a trimmed list, IPv4 and IPv6', () => {
    expect(
      parseEnv({
        ...valid,
        TRADINGVIEW_WEBHOOK_IPS: ' 52.89.214.238 , 34.212.75.30,,2001:db8::1 ',
      }).TRADINGVIEW_WEBHOOK_IPS,
    ).toEqual(['52.89.214.238', '34.212.75.30', '2001:db8::1']);
  });

  it('refuses an entry that is not an address, naming the variable and never the value', () => {
    let message = '';
    try {
      parseEnv({ ...valid, TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238,not-an-ip-SENTINEL' });
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toMatch(/TRADINGVIEW_WEBHOOK_IPS/);
    expect(message).not.toMatch(/SENTINEL/);
  });

  it('refuses to run in production without the TradingView addresses', () => {
    const production = { ...valid, ...google, NODE_ENV: 'production' };
    expect(() => parseEnv(production)).toThrow(
      /TRADINGVIEW_WEBHOOK_IPS: is required in production/,
    );
    expect(() => parseEnv({ ...production, TRADINGVIEW_WEBHOOK_IPS: '' })).toThrow(
      /TRADINGVIEW_WEBHOOK_IPS: is required in production/,
    );
    expect(parseEnv({ ...production, ...tradingView }).NODE_ENV).toBe('production');
  });

  it('keeps Binance off unless it is switched on', () => {
    expect(parseEnv({ ...valid }).BINANCE_NETWORK).toBeUndefined();
    expect(parseEnv({ ...valid, BINANCE_NETWORK: 'testnet' }).BINANCE_NETWORK).toBe('testnet');
  });

  it('only knows the Binance testnet: the real exchange cannot be named', () => {
    for (const value of ['mainnet', 'live', 'production', 'TESTNET', 'testnet ', '']) {
      expect(() => parseEnv({ ...valid, BINANCE_NETWORK: value }), value).toThrow(
        /BINANCE_NETWORK/,
      );
    }
  });

  it('refuses to run the Binance testnet in production', () => {
    expect(() =>
      parseEnv({
        ...valid,
        ...google,
        ...tradingView,
        NODE_ENV: 'production',
        BINANCE_NETWORK: 'testnet',
      }),
    ).toThrow(/BINANCE_NETWORK: is not allowed in production/);
    // Without it, production boots as before.
    expect(parseEnv({ ...valid, ...google, ...tradingView, NODE_ENV: 'production' }).NODE_ENV).toBe(
      'production',
    );
  });

  it('returns a frozen object so config cannot be mutated at runtime', () => {
    const env = parseEnv({ ...valid });
    expect(Object.isFrozen(env)).toBe(true);
  });
});
