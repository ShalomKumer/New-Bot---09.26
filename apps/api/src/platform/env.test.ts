import { describe, expect, it } from 'vitest';
import {
  EnvValidationError,
  backupSettings,
  botCheckSettings,
  googleOAuthConfig,
  parseEnv,
  sesConfig,
} from './env.js';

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

/** What production asks on top of the rest: every address https, and the number of proxies in front of the API. */
const publicSite = {
  CORS_ORIGINS: 'https://app.example.com',
  WEB_APP_URL: 'https://app.example.com',
  GOOGLE_REDIRECT_URI: 'https://app.example.com/api/auth/google/callback',
  TRUST_PROXY_HOPS: '1',
} satisfies NodeJS.ProcessEnv;

/** The mail provider: Amazon SES, all four together (the key is AWS's own documentation example, which opens nothing). */
const mail = {
  MAIL_FROM: 'no-reply@app.example.com',
  SES_REGION: 'eu-central-1',
  SES_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
  SES_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
} satisfies NodeJS.ProcessEnv;

/** The bot check: Cloudflare's published dummy pair, which passes every proof and opens nothing. */
const botCheck = {
  TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
} satisfies NodeJS.ProcessEnv;

/** The second copy of the database: a bucket, the key that may only put into it (AWS's own documentation example) and a public age key. */
const backup = {
  BACKUP_S3_BUCKET: 'skm-backups-frankfurt',
  BACKUP_S3_REGION: 'eu-central-1',
  BACKUP_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
  BACKUP_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
  BACKUP_AGE_RECIPIENT: 'age12lxngk4tgpl4g7m0rkrn0ggntcq9tr7u3rv548udec8vnz9gz5ts8002nu',
} satisfies NodeJS.ProcessEnv;

/** A complete production environment: the others spread over it change one thing each. */
const production = {
  ...valid,
  ...google,
  ...tradingView,
  ...publicSite,
  ...mail,
  ...botCheck,
  ...backup,
  NODE_ENV: 'production',
} satisfies NodeJS.ProcessEnv;

describe('parseEnv', () => {
  it('applies safe defaults for optional settings', () => {
    const env = parseEnv({ ...valid });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('takes the outside monitor only as an https address, and none by default', () => {
    expect(parseEnv({ ...valid }).OPS_HEARTBEAT_URL).toBeUndefined();
    expect(
      parseEnv({ ...valid, OPS_HEARTBEAT_URL: 'https://monitor.example.test/ping/a' })
        .OPS_HEARTBEAT_URL,
    ).toBe('https://monitor.example.test/ping/a');
    for (const bad of ['http://monitor.example.test/ping/a', 'monitor', '']) {
      expect(() => parseEnv({ ...valid, OPS_HEARTBEAT_URL: bad })).toThrow(/OPS_HEARTBEAT_URL/);
    }
    expect(() =>
      parseEnv({ ...valid, OPS_HEARTBEAT_URL: 'http://monitor.example.test/a' }),
    ).toThrow('OPS_HEARTBEAT_URL: must be an https address');
  });

  it('parses a list of allowed origins', () => {
    const env = parseEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:5173, https://app.example.com ',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('reads an origin written with a trailing slash, a path or capitals as the origin a browser sends', () => {
    const env = parseEnv({
      ...valid,
      CORS_ORIGINS: 'http://localhost:5173/, HTTPS://App.Example.com/some/path?x=1',
    });

    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://app.example.com']);
  });

  it('refuses an entry that is a URL but not an http or https origin: its origin would be "null", which a sandboxed page sends', () => {
    for (const entry of [
      'localhost:3000',
      'data:,x',
      'mailto:a@b.example',
      'ftp://files.example.com',
    ]) {
      let message = '';
      try {
        parseEnv({ ...valid, CORS_ORIGINS: `http://localhost:5173,${entry}` });
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }

      expect(message, entry).toMatch(
        /CORS_ORIGINS\.\d+: every origin must be an http or https address/,
      );
      expect(message).not.toContain(entry);
    }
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
    expect(parseEnv(production).NODE_ENV).toBe('production');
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
    const withoutAddresses = { ...production, TRADINGVIEW_WEBHOOK_IPS: undefined };
    expect(() => parseEnv(withoutAddresses)).toThrow(
      /TRADINGVIEW_WEBHOOK_IPS: is required in production/,
    );
    expect(() => parseEnv({ ...production, TRADINGVIEW_WEBHOOK_IPS: '' })).toThrow(
      /TRADINGVIEW_WEBHOOK_IPS: is required in production/,
    );
    expect(parseEnv(production).NODE_ENV).toBe('production');
  });

  it('returns a frozen object so config cannot be mutated at runtime', () => {
    const env = parseEnv({ ...valid });
    expect(Object.isFrozen(env)).toBe(true);
  });

  it('keeps Binance off unless it is switched on', () => {
    expect(parseEnv({ ...valid }).BINANCE_NETWORK).toBeUndefined();
    expect(parseEnv({ ...valid, BINANCE_NETWORK: 'testnet' }).BINANCE_NETWORK).toBe('testnet');
  });

  it('names only the testnet: the real exchange has a switch of its own, never a value of this one', () => {
    for (const value of ['mainnet', 'live', 'production', 'TESTNET', 'testnet ', '']) {
      expect(() => parseEnv({ ...valid, BINANCE_NETWORK: value }), value).toThrow(
        /BINANCE_NETWORK/,
      );
    }
  });

  it('refuses the Binance testnet in production unless the public server says it is meant to', () => {
    expect(() => parseEnv({ ...production, BINANCE_NETWORK: 'testnet' })).toThrow(
      /BINANCE_NETWORK: is not allowed in production/,
    );
    expect(() =>
      parseEnv({ ...production, BINANCE_NETWORK: 'testnet', ALLOW_TESTNET_IN_PRODUCTION: 'false' }),
    ).toThrow(/BINANCE_NETWORK: is not allowed in production/);
    // Without a network, production boots as before - the switch alone changes nothing.
    expect(parseEnv(production).BINANCE_NETWORK).toBeUndefined();
    expect(parseEnv({ ...production, ALLOW_TESTNET_IN_PRODUCTION: 'true' }).BINANCE_NETWORK).toBe(
      undefined,
    );
  });

  it('lets a public server run on the testnet when both variables say so', () => {
    const env = parseEnv({
      ...production,
      BINANCE_NETWORK: 'testnet',
      ALLOW_TESTNET_IN_PRODUCTION: 'true',
    });

    expect(env.BINANCE_NETWORK).toBe('testnet');
    expect(env.ALLOW_TESTNET_IN_PRODUCTION).toBe(true);
  });

  it('reads the switch as exactly true or false, and false when it is not there', () => {
    expect(parseEnv({ ...valid }).ALLOW_TESTNET_IN_PRODUCTION).toBe(false);
    for (const value of ['yes', '1', 'TRUE', 'True', '', ' true']) {
      expect(() => parseEnv({ ...valid, ALLOW_TESTNET_IN_PRODUCTION: value }), value).toThrow(
        /ALLOW_TESTNET_IN_PRODUCTION: must be one of: true, false/,
      );
    }
  });

  it('keeps the testnet out of production for a development setting that is only copied over', () => {
    // A development .env carries BINANCE_NETWORK=testnet; copying it to a server must not be enough.
    expect(() =>
      parseEnv({
        ...production,
        BINANCE_NETWORK: 'testnet',
        ALLOW_TESTNET_IN_PRODUCTION: undefined,
      }),
    ).toThrow(/BINANCE_NETWORK/);
  });
});

describe('the real exchange', () => {
  const OWNER = 'a1b2c3d4e5f60718293a4b5c';

  it('is off unless it is switched on, and reads the switch as exactly true or false', () => {
    expect(parseEnv({ ...production }).BINANCE_MAINNET).toBe(false);
    expect(parseEnv({ ...production, BINANCE_MAINNET: 'false' }).BINANCE_MAINNET).toBe(false);
    for (const value of ['yes', '1', 'TRUE', ' true', '']) {
      expect(() => parseEnv({ ...production, BINANCE_MAINNET: value }), value).toThrow(
        /BINANCE_MAINNET: must be one of: true, false/,
      );
    }
  });

  it('is switched on in production only: a development machine, a test and a rehearsal can never reach it', () => {
    expect(() => parseEnv({ ...valid, BINANCE_MAINNET: 'true' })).toThrow(
      /BINANCE_MAINNET: is allowed only in production/,
    );
    expect(() => parseEnv({ ...valid, NODE_ENV: 'test', BINANCE_MAINNET: 'true' })).toThrow(
      /BINANCE_MAINNET: is allowed only in production/,
    );
    expect(parseEnv({ ...production, BINANCE_MAINNET: 'true' }).BINANCE_MAINNET).toBe(true);
  });

  it('does not need the testnet, and does not switch it on: the two switches are independent', () => {
    const env = parseEnv({ ...production, BINANCE_MAINNET: 'true' });
    expect(env.BINANCE_NETWORK).toBeUndefined();

    const both = parseEnv({
      ...production,
      BINANCE_MAINNET: 'true',
      BINANCE_NETWORK: 'testnet',
      ALLOW_TESTNET_IN_PRODUCTION: 'true',
    });
    expect(both.BINANCE_MAINNET).toBe(true);
    expect(both.BINANCE_NETWORK).toBe('testnet');
  });

  it('is open to nobody unless the server says so: the switch of real money is off by default, which is the kill switch', () => {
    expect(parseEnv({ ...production }).REAL_MONEY_OPEN).toBe(false);
    expect(parseEnv({ ...production, BINANCE_MAINNET: 'true' }).REAL_MONEY_OPEN).toBe(false);
    expect(
      parseEnv({ ...production, BINANCE_MAINNET: 'true', REAL_MONEY_OPEN: 'true' }).REAL_MONEY_OPEN,
    ).toBe(true);
  });

  it('reads the switch of real money as exactly true or false', () => {
    for (const value of ['yes', '1', 'TRUE', ' true', '']) {
      expect(
        () => parseEnv({ ...production, BINANCE_MAINNET: 'true', REAL_MONEY_OPEN: value }),
        value,
      ).toThrow(/REAL_MONEY_OPEN: must be one of: true, false/);
    }
  });

  it('opens the real exchange only where it is switched on: there is nothing to open without BINANCE_MAINNET', () => {
    expect(() => parseEnv({ ...production, REAL_MONEY_OPEN: 'true' })).toThrow(
      /REAL_MONEY_OPEN: needs BINANCE_MAINNET=true/,
    );
    expect(() => parseEnv({ ...valid, REAL_MONEY_OPEN: 'true' })).toThrow(
      /REAL_MONEY_OPEN: needs BINANCE_MAINNET=true/,
    );
  });

  it('stops at boot for the retired variable that named one account, says what replaced it, and never writes the value', () => {
    for (const env of [production, { ...production, BINANCE_MAINNET: 'true' }, valid]) {
      const failure = (() => {
        try {
          parseEnv({ ...env, REAL_MONEY_OWNER_ID: OWNER });
          return null;
        } catch (error) {
          return error as Error;
        }
      })();
      expect(failure).not.toBeNull();
      expect(failure?.message).toMatch(/REAL_MONEY_OWNER_ID: was replaced by REAL_MONEY_OPEN/);
      expect(failure?.message).not.toContain(OWNER);
    }
  });
});

describe('the mail provider', () => {
  it('is not configured in development without the four variables, and the mails go to the log', () => {
    expect(sesConfig(parseEnv({ ...valid }))).toBeNull();
  });

  it('reads the four together as one configuration', () => {
    expect(sesConfig(parseEnv({ ...valid, ...mail }))).toEqual({
      from: 'no-reply@app.example.com',
      region: 'eu-central-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    });
  });

  it('refuses a half of it, naming each variable that is missing', () => {
    for (const missing of Object.keys(mail)) {
      const partial = { ...valid, ...mail, [missing]: undefined };
      expect(() => parseEnv(partial), `missing ${missing}`).toThrow(
        new RegExp(`${missing}: is required when any mail variable is set`),
      );
    }
    expect(() => parseEnv({ ...valid, MAIL_FROM: 'no-reply@app.example.com' })).toThrow(
      /SES_REGION: is required when any mail variable is set/,
    );
  });

  it('is required in production, where the console mailer cannot exist', () => {
    const withoutMail = {
      ...production,
      MAIL_FROM: undefined,
      SES_REGION: undefined,
      SES_ACCESS_KEY_ID: undefined,
      SES_SECRET_ACCESS_KEY: undefined,
    };

    for (const key of Object.keys(mail)) {
      expect(() => parseEnv(withoutMail), key).toThrow(
        new RegExp(`${key}: is required in production`),
      );
    }
    expect(parseEnv(production).NODE_ENV).toBe('production');
  });

  it('reads each variable in the shape it has: an address, a region, a key id, a secret of a real length', () => {
    for (const [key, bad] of [
      ['MAIL_FROM', 'not-an-address'],
      ['MAIL_FROM', ''],
      ['SES_REGION', 'EU-CENTRAL-1'],
      ['SES_REGION', 'eu-central'],
      ['SES_REGION', 'europe'],
      ['SES_ACCESS_KEY_ID', 'akiaiosfodnn7example'],
      ['SES_ACCESS_KEY_ID', 'AKIA'],
      ['SES_SECRET_ACCESS_KEY', 'too-short'],
    ] as const) {
      expect(() => parseEnv({ ...valid, ...mail, [key]: bad }), `${key}=${bad}`).toThrow(
        new RegExp(key),
      );
    }
    for (const region of ['eu-central-1', 'il-central-1', 'us-east-1', 'us-gov-west-1']) {
      expect(parseEnv({ ...valid, ...mail, SES_REGION: region }).SES_REGION).toBe(region);
    }
  });

  it('never writes a value it refused: not the key, not the secret, not the address', () => {
    let message = '';
    try {
      parseEnv({
        ...valid,
        MAIL_FROM: 'SENTINEL-address',
        SES_REGION: 'SENTINEL-region',
        SES_ACCESS_KEY_ID: 'sentinel-key-id',
        SES_SECRET_ACCESS_KEY: 'SENTINEL',
      });
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toMatch(/MAIL_FROM/);
    expect(message.toLowerCase()).not.toContain('sentinel');
  });
});

describe('the bot check', () => {
  it('is off in development without the two keys: the forms need no Cloudflare account', () => {
    expect(botCheckSettings(parseEnv({ ...valid }))).toBeNull();
  });

  it('reads the two keys together as one configuration, with no hostname to check outside production', () => {
    expect(botCheckSettings(parseEnv({ ...valid, ...botCheck }))).toEqual({
      siteKey: '1x00000000000000000000AA',
      secretKey: '1x0000000000000000000000000000000AA',
      expectedHostname: null,
    });
  });

  it('in production expects the proof to have been made on the site’s own hostname', () => {
    expect(botCheckSettings(parseEnv(production))?.expectedHostname).toBe('app.example.com');
  });

  it('refuses one key without the other, naming the one that is missing', () => {
    expect(() => parseEnv({ ...valid, TURNSTILE_SITE_KEY: botCheck.TURNSTILE_SITE_KEY })).toThrow(
      /TURNSTILE_SECRET_KEY: is required when any TURNSTILE_\* variable is set/,
    );
    expect(() =>
      parseEnv({ ...valid, TURNSTILE_SECRET_KEY: botCheck.TURNSTILE_SECRET_KEY }),
    ).toThrow(/TURNSTILE_SITE_KEY: is required when any TURNSTILE_\* variable is set/);
  });

  it('is required in production: a public server never runs with the forms open to bots', () => {
    const without = {
      ...production,
      TURNSTILE_SITE_KEY: undefined,
      TURNSTILE_SECRET_KEY: undefined,
    };
    for (const key of Object.keys(botCheck)) {
      expect(() => parseEnv(without), key).toThrow(new RegExp(`${key}: is required in production`));
    }
    expect(parseEnv(production).NODE_ENV).toBe('production');
  });

  it('reads each key in the shape it has: letters, digits, "_" and "-", of a real length', () => {
    for (const key of Object.keys(botCheck)) {
      for (const bad of [
        '',
        'short',
        'has spaces in it and is long enough',
        `${'a'.repeat(20)}\u200f`,
        'a'.repeat(101),
      ]) {
        expect(() => parseEnv({ ...valid, ...botCheck, [key]: bad }), `${key}=${bad}`).toThrow(
          new RegExp(key),
        );
      }
    }
  });

  it('never writes a value it refused: not the secret key', () => {
    let message = '';
    try {
      parseEnv({ ...valid, ...botCheck, TURNSTILE_SECRET_KEY: 'SENTINEL secret with spaces' });
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }
    expect(message).toMatch(/TURNSTILE_SECRET_KEY/);
    expect(message.toLowerCase()).not.toContain('sentinel');
  });
});

describe('the second copy of the database', () => {
  it('is off on a development machine without the five settings: no copy is made', () => {
    expect(backupSettings(parseEnv({ ...valid }))).toBeNull();
  });

  it('reads the five settings together as one configuration', () => {
    expect(backupSettings(parseEnv({ ...valid, ...backup }))).toEqual({
      bucket: 'skm-backups-frankfurt',
      region: 'eu-central-1',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      recipient: 'age12lxngk4tgpl4g7m0rkrn0ggntcq9tr7u3rv548udec8vnz9gz5ts8002nu',
    });
  });

  it('refuses a part of the five without the rest, naming each one that is missing', () => {
    for (const key of Object.keys(backup)) {
      const others = { ...backup, [key]: undefined };
      expect(() => parseEnv({ ...valid, ...others }), key).toThrow(
        new RegExp(`${key}: is required when any BACKUP_[*] variable is set`),
      );
    }
  });

  it('is required in production: a public server never runs without its second copy', () => {
    const without = Object.fromEntries(Object.keys(backup).map((key) => [key, undefined]));
    for (const key of Object.keys(backup)) {
      expect(() => parseEnv({ ...production, ...without }), key).toThrow(
        new RegExp(`${key}: is required in production`),
      );
    }
    expect(parseEnv(production).NODE_ENV).toBe('production');
  });

  it('reads each setting in the shape it has: a bucket name without dots, a region, an age public key', () => {
    const bad: ReadonlyArray<readonly [string, string]> = [
      ['BACKUP_S3_BUCKET', 'has.dots.in.it'],
      ['BACKUP_S3_BUCKET', 'UPPER-case-bucket'],
      ['BACKUP_S3_BUCKET', 'ab'],
      ['BACKUP_S3_BUCKET', `-starts-with-a-dash`],
      ['BACKUP_S3_REGION', 'europe'],
      ['BACKUP_S3_REGION', 'EU-CENTRAL-1'],
      ['BACKUP_ACCESS_KEY_ID', 'akiaiosfodnn7example'],
      ['BACKUP_SECRET_ACCESS_KEY', 'too-short'],
      // The private half of an age pair must never be accepted where the public one goes.
      ['BACKUP_AGE_RECIPIENT', `AGE-SECRET-KEY-1${'Q'.repeat(58)}`],
      ['BACKUP_AGE_RECIPIENT', `age1${'q'.repeat(57)}`],
      ['BACKUP_AGE_RECIPIENT', `age1${'Q'.repeat(58)}`],
      ['BACKUP_AGE_RECIPIENT', `${'q'.repeat(62)}`],
      // The right shape and a wrong checksum: a mistyped letter is found at boot, not by the first night's copy.
      ['BACKUP_AGE_RECIPIENT', `age1${'q'.repeat(58)}`],
      [
        'BACKUP_AGE_RECIPIENT',
        `${'age12lxngk4tgpl4g7m0rkrn0ggntcq9tr7u3rv548udec8vnz9gz5ts8002nu'.slice(0, -1)}q`,
      ],
    ];
    for (const [key, value] of bad) {
      expect(() => parseEnv({ ...valid, ...backup, [key]: value }), `${key}=${value}`).toThrow(
        new RegExp(key),
      );
    }
  });

  it('never writes a value it refused: not the secret key, not a private age key pasted by mistake', () => {
    for (const [key, secret] of [
      ['BACKUP_SECRET_ACCESS_KEY', 'SENTINEL short'],
      ['BACKUP_AGE_RECIPIENT', 'AGE-SECRET-KEY-1SENTINELSENTINEL'],
    ] as const) {
      let message = '';
      try {
        parseEnv({ ...valid, ...backup, [key]: secret });
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }
      expect(message).toMatch(new RegExp(key));
      expect(message.toLowerCase()).not.toContain('sentinel');
    }
  });
});

describe('what production asks of a public server', () => {
  it('needs the number of proxies in front of the API, with no default', () => {
    const withoutHops = { ...production, TRUST_PROXY_HOPS: undefined };

    expect(() => parseEnv(withoutHops)).toThrow(/TRUST_PROXY_HOPS: is required in production/);
    for (const hops of ['0', '1', '2', '3']) {
      expect(parseEnv({ ...production, TRUST_PROXY_HOPS: hops }).TRUST_PROXY_HOPS).toBe(
        Number(hops),
      );
    }
  });

  it('reads the number of proxies as a whole number from 0 to 3 and nothing else - an empty value is not zero', () => {
    for (const bad of ['', ' ', '-1', '4', '1.5', 'one', '01', '10']) {
      expect(() => parseEnv({ ...production, TRUST_PROXY_HOPS: bad }), bad).toThrow(
        /TRUST_PROXY_HOPS/,
      );
    }
  });

  it('leaves the number of proxies unset outside production, where the app uses one hop', () => {
    expect(parseEnv({ ...valid }).TRUST_PROXY_HOPS).toBeUndefined();
    expect(parseEnv({ ...valid, TRUST_PROXY_HOPS: '2' }).TRUST_PROXY_HOPS).toBe(2);
  });

  it('accepts only https addresses, each named by its variable', () => {
    expect(() => parseEnv({ ...production, WEB_APP_URL: 'http://app.example.com' })).toThrow(
      /WEB_APP_URL: must be https in production/,
    );
    expect(() =>
      parseEnv({ ...production, CORS_ORIGINS: 'https://app.example.com,http://other.example.com' }),
    ).toThrow(/CORS_ORIGINS: every origin must be https in production/);
    expect(() =>
      parseEnv({
        ...production,
        GOOGLE_REDIRECT_URI: 'http://app.example.com/api/auth/google/callback',
      }),
    ).toThrow(/GOOGLE_REDIRECT_URI: must be https in production/);
    expect(parseEnv(production).WEB_APP_URL).toBe('https://app.example.com');
  });

  it('does not ask for https outside production: development runs on localhost over http', () => {
    expect(parseEnv({ ...valid }).WEB_APP_URL).toBe('http://localhost:5173');
  });

  it('never writes an address it refused: the message names the variable and what is wrong', () => {
    const secret = 'SENTINEL-host-123';
    let message = '';
    try {
      parseEnv({
        ...production,
        WEB_APP_URL: `http://${secret}.example.com`,
        CORS_ORIGINS: `https://app.example.com,http://${secret}.example.com`,
        GOOGLE_REDIRECT_URI: `http://${secret}.example.com/cb`,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : '';
    }

    expect(message).toMatch(/must be https in production/);
    expect(message).not.toContain(secret);
  });
});
