import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  forgetUsedCodes,
  RISK_ACCEPTED,
  totpNow,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { ConnectionModel } from './connection.model.js';
import type { SymbolMarket } from '../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../test/fake-exchange.js';

useMemoryMongo();

const baseEnv = createTestEnv();
const PASSWORD = 'correct horse battery staple';

/** How many times each market's adapter was asked: the real one must not be asked for an account that may not use it. */
const asked = { testnet: 0, mainnet: 0 };

/**
 * The exchange of each market, keyed off the key a test sends:
 * - "too-broad-key" -> the key can do more than trade on the spot market;
 * - "unlocked-key"  -> the key is not locked to an address;
 * - "withdraw-key"  -> the key can move money out;
 * - anything else   -> a trade-only key, locked to an address (on the testnet there is nothing to read about the key).
 */
const adapterOf = (network: 'testnet' | 'mainnet'): ExchangeKeyVerifier & SymbolMarket => ({
  id: 'binance',
  network,
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => {
    asked[network] += 1;
    const scope = apiKey.startsWith('too-broad')
      ? ('too_broad' as const)
      : apiKey.startsWith('unlocked')
        ? ('not_ip_restricted' as const)
        : ('verified' as const);
    return {
      accountId: `${network}-uid-of-${apiKey}`,
      canTrade: true,
      canWithdraw: apiKey.startsWith('withdraw'),
      ...(network === 'mainnet' ? { keyScope: scope } : {}),
    };
  },
});

/** The site as the server runs it: both markets, and - when it names one - the owner of real money. */
const appFor = (
  ownerId: string | undefined,
  adapters = [adapterOf('testnet'), adapterOf('mainnet')],
) =>
  createApp({
    env: { ...baseEnv, ...(ownerId === undefined ? {} : { REAL_MONEY_OWNER_ID: ownerId }) },
    logger: createTestLogger(baseEnv),
    isDatabaseConnected: () => true,
    exchangeAdapters: adapters,
  });
const anyApp = appFor(undefined);

beforeEach(() => {
  asked.testnet = 0;
  asked.mainnet = 0;
});

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

let people = 0;
const registerUser = async (label = 'person') => {
  people += 1;
  const res = await request(anyApp)
    .post('/api/auth/register')
    .send({
      email: `${label}-${String(people)}@example.com`,
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieOf(res), userId };
};

let strategies = 0;
const createStrategy = async () => {
  const admin = await registerUser('admin');
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, baseEnv);
  strategies += 1;
  const created = await request(anyApp)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({ key: `real-bot-${strategies}`, name: 'Real bot', symbol: 'BTCUSDT', timeframe: '1D' });
  expect(created.status).toBe(201);
  await request(anyApp)
    .patch(`/api/admin/bots/${created.body.bot.id}/status`)
    .set('Cookie', admin.cookie)
    .send({ status: 'active' });
  return created.body.bot as { id: string };
};

/** The owner of the site: an account with two-factor on, named by the server. */
const makeOwner = async () => {
  const person = await registerUser('owner');
  const secret = await enableTwoFactorFor(person.userId, baseEnv);
  return { ...person, secret, app: appFor(person.userId) };
};

const proofOf = (secret: string, password = PASSWORD) => ({
  currentPassword: password,
  twoFactorCode: totpNow(secret),
});

let keys = 0;
const startBody = (botId: string, overrides: Record<string, unknown> = {}) => {
  keys += 1;
  return {
    botId,
    exchange: 'binance',
    label: 'Real sub-account',
    subAccountRef: `sub-${String(keys)}`,
    apiKey: `valid-looking-key-${String(keys)}`,
    apiSecret: 'a-valid-looking-secret',
    riskAccepted: RISK_ACCEPTED,
    mode: 'manual',
    ...overrides,
  };
};

const startOnMainnet = (
  app: ReturnType<typeof appFor>,
  cookie: string,
  botId: string,
  overrides: Record<string, unknown> = {},
) =>
  request(app)
    .post('/api/connections')
    .set('Cookie', cookie)
    .send(startBody(botId, { network: 'mainnet', ...overrides }));

const failedPasswords = async (userId: string) =>
  (await UserModel.findById(userId).select('+failedLoginCount').lean())?.failedLoginCount ?? 0;

describe('starting a bot on the real exchange', () => {
  it('is the owner’s, with the password and a code: the bot is stored on the real market, the real market’s adapter alone is asked, and it is recorded', async () => {
    const owner = await makeOwner();
    const strategy = await createStrategy();

    const res = await startOnMainnet(owner.app, owner.cookie, strategy.id, proofOf(owner.secret));

    expect(res.status).toBe(201);
    expect(res.body.connection.account.network).toBe('mainnet');
    expect(asked).toEqual({ testnet: 0, mainnet: 1 });
    const stored = await ConnectionModel.findById(res.body.connection.id).lean();
    expect(stored?.account.network).toBe('mainnet');
    expect(stored?.account.exchangeUid).toMatch(/^mainnet-uid-of-/);
    const entry = await waitForAuditEntry({
      action: 'connection.create',
      actorUserId: owner.userId,
    });
    expect(entry.metadata).toMatchObject({ network: 'mainnet', exchange: 'binance' });
    // Neither the password nor the code is anywhere in what was recorded or returned.
    expect(JSON.stringify([entry, res.body])).not.toContain(PASSWORD);
  });

  it('is refused to every other account, with nothing asked of the exchange and nothing stored - and the refusal is recorded', async () => {
    const owner = await makeOwner();
    const stranger = await registerUser('stranger');
    await enableTwoFactorFor(stranger.userId, baseEnv);
    const strategy = await createStrategy();

    const res = await startOnMainnet(owner.app, stranger.cookie, strategy.id, {
      currentPassword: PASSWORD,
      twoFactorCode: '123456',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });
    expect(await ConnectionModel.countDocuments()).toBe(0);
    expect(await failedPasswords(stranger.userId)).toBe(0);
    const entry = await waitForAuditEntry({
      action: 'connection.create',
      actorUserId: stranger.userId,
      outcome: 'failure',
    });
    expect(entry.metadata).toMatchObject({ reason: 'real_money_not_allowed', network: 'mainnet' });
    // It says nothing of who the owner is.
    expect(JSON.stringify(res.body)).not.toContain(owner.userId);
  });

  it('is refused before anything else is looked at: a stranger who asks about a strategy that does not exist hears the same refusal, never a 404', async () => {
    const owner = await makeOwner();
    const stranger = await registerUser('stranger');

    const res = await startOnMainnet(owner.app, stranger.cookie, new Types.ObjectId().toString(), {
      currentPassword: PASSWORD,
      twoFactorCode: '123456',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
  });

  it('is refused to everybody while the server names no owner - the kill switch - even to the account that was the owner', async () => {
    const owner = await makeOwner();
    const strategy = await createStrategy();
    const withoutOwner = appFor(undefined);

    const res = await startOnMainnet(
      withoutOwner,
      owner.cookie,
      strategy.id,
      proofOf(owner.secret),
    );

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
    expect(asked.mainnet).toBe(0);
  });

  it('needs two-factor on: an owner without it is told so, before the password is looked at', async () => {
    const owner = await registerUser('owner');
    const app = appFor(owner.userId);
    const strategy = await createStrategy();

    const res = await startOnMainnet(app, owner.cookie, strategy.id, {
      currentPassword: PASSWORD,
      twoFactorCode: '123456',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAL_MONEY_TWO_FACTOR_REQUIRED');
    expect(asked.mainnet).toBe(0);
    expect(await failedPasswords(owner.userId)).toBe(0);
  });

  it.each([
    ['the password', { twoFactorCode: '123456' }],
    ['the code', { currentPassword: PASSWORD }],
    ['both', {}],
  ])(
    'does not start without %s: the request is refused as it is shaped, and nothing is asked',
    async (_name, proof) => {
      const owner = await makeOwner();
      const strategy = await createStrategy();

      const res = await startOnMainnet(owner.app, owner.cookie, strategy.id, proof);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(asked).toEqual({ testnet: 0, mainnet: 0 });
      expect(await ConnectionModel.countDocuments()).toBe(0);
    },
  );

  it('refuses a wrong password, counts it on the login lock, and does not send the key anywhere', async () => {
    const owner = await makeOwner();
    const strategy = await createStrategy();

    const res = await startOnMainnet(
      owner.app,
      owner.cookie,
      strategy.id,
      proofOf(owner.secret, 'a wrong password'),
    );

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    expect(asked.mainnet).toBe(0);
    expect(await failedPasswords(owner.userId)).toBe(1);
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('refuses a wrong code, and the same code cannot be used twice', async () => {
    const owner = await makeOwner();
    const strategy = await createStrategy();
    const wrong = totpNow(owner.secret) === '000000' ? '000001' : '000000';

    const refused = await startOnMainnet(owner.app, owner.cookie, strategy.id, {
      currentPassword: PASSWORD,
      twoFactorCode: wrong,
    });
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(asked.mainnet).toBe(0);

    const code = totpNow(owner.secret);
    const first = await startOnMainnet(owner.app, owner.cookie, strategy.id, {
      currentPassword: PASSWORD,
      twoFactorCode: code,
    });
    expect(first.status).toBe(201);

    const other = await createStrategy();
    const replay = await startOnMainnet(owner.app, owner.cookie, other.id, {
      currentPassword: PASSWORD,
      twoFactorCode: code,
    });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(asked.mainnet).toBe(1);
  });

  it('is 503 when this server has no adapter for the real market - and the password and the code are not spent on it', async () => {
    const owner = await makeOwner();
    const strategy = await createStrategy();
    const testnetOnly = appFor(owner.userId, [adapterOf('testnet')]);

    const res = await startOnMainnet(
      testnetOnly,
      owner.cookie,
      strategy.id,
      proofOf(owner.secret, 'a wrong password'),
    );

    expect(res.status).toBe(503);
    expect(await failedPasswords(owner.userId)).toBe(0);
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });
  });

  it.each([
    ['too-broad-key', 'KEY_TOO_BROAD', 'key_too_broad'],
    ['unlocked-key', 'KEY_NOT_IP_RESTRICTED', 'key_not_ip_restricted'],
    ['withdraw-key', 'WITHDRAWAL_PERMISSION_DETECTED', 'withdrawal_permission'],
  ])(
    'refuses the key %s with its own code, stores nothing and records the reason',
    async (apiKey, code, reason) => {
      const owner = await makeOwner();
      const strategy = await createStrategy();

      const res = await startOnMainnet(owner.app, owner.cookie, strategy.id, {
        ...proofOf(owner.secret),
        apiKey,
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe(code);
      expect(await ConnectionModel.countDocuments()).toBe(0);
      const entry = await waitForAuditEntry({
        action: 'connection.create',
        actorUserId: owner.userId,
        outcome: 'failure',
      });
      expect(entry.metadata).toMatchObject({ reason, network: 'mainnet' });
    },
  );

  it('takes no password where none is needed: the testnet refuses a request that carries the proof', async () => {
    const person = await registerUser();
    const strategy = await createStrategy();

    const res = await request(anyApp)
      .post('/api/connections')
      .set('Cookie', person.cookie)
      .send(startBody(strategy.id, { currentPassword: PASSWORD, twoFactorCode: '123456' }));

    expect(res.status).toBe(400);
    expect(asked.testnet).toBe(0);
  });

  it('still starts on the testnet for anyone, with no proof, when the request names no network or names the testnet', async () => {
    const person = await registerUser();
    const first = await createStrategy();
    const second = await createStrategy();

    const unnamed = await request(anyApp)
      .post('/api/connections')
      .set('Cookie', person.cookie)
      .send(startBody(first.id));
    const named = await request(anyApp)
      .post('/api/connections')
      .set('Cookie', person.cookie)
      .send(startBody(second.id, { network: 'testnet' }));

    expect(unnamed.status).toBe(201);
    expect(named.status).toBe(201);
    expect(unnamed.body.connection.account.network).toBe('testnet');
    expect(named.body.connection.account.network).toBe('testnet');
    expect(asked).toEqual({ testnet: 2, mainnet: 0 });
  });

  it('refuses a network that does not exist', async () => {
    const person = await registerUser();
    const strategy = await createStrategy();

    const res = await request(anyApp)
      .post('/api/connections')
      .set('Cookie', person.cookie)
      .send(startBody(strategy.id, { network: 'live' }));

    expect(res.status).toBe(400);
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });
  });
});

describe('a bot of the real market that already exists', () => {
  /** The owner with a bot on the real market, made the way the product makes it. */
  const ownerWithBot = async () => {
    const owner = await makeOwner();
    const strategy = await createStrategy();
    const started = await startOnMainnet(
      owner.app,
      owner.cookie,
      strategy.id,
      proofOf(owner.secret),
    );
    expect(started.status).toBe(201);
    await forgetUsedCodes(owner.userId);
    asked.testnet = 0;
    asked.mainnet = 0;
    return { ...owner, id: started.body.connection.id as string };
  };

  const KEY_OF = async (id: string) =>
    ((await ConnectionModel.findById(id).lean())?.account.exchangeUid ?? '').replace(
      /^mainnet-uid-of-/,
      '',
    );

  it('takes a new key only from its owner, with the password and a code, and asks only the real market', async () => {
    const bot = await ownerWithBot();
    const key = await KEY_OF(bot.id);

    const missing = await request(bot.app)
      .put(`/api/connections/${bot.id}/account/key`)
      .set('Cookie', bot.cookie)
      .send({ apiKey: key, apiSecret: 'a-brand-new-valid-secret' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('REAL_MONEY_PROOF_REQUIRED');
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });

    const done = await request(bot.app)
      .put(`/api/connections/${bot.id}/account/key`)
      .set('Cookie', bot.cookie)
      .send({ apiKey: key, apiSecret: 'a-brand-new-valid-secret', ...proofOf(bot.secret) });
    expect(done.status).toBe(200);
    expect(asked).toEqual({ testnet: 0, mainnet: 1 });
  });

  it('answers 503 for a new key when this server has no adapter for the real market - it never falls back to the testnet’s, and the password and the code are not spent', async () => {
    const bot = await ownerWithBot();
    const key = await KEY_OF(bot.id);
    const testnetOnly = appFor(bot.userId, [adapterOf('testnet')]);

    const res = await request(testnetOnly)
      .put(`/api/connections/${bot.id}/account/key`)
      .set('Cookie', bot.cookie)
      .send({
        apiKey: key,
        apiSecret: 'a-brand-new-valid-secret',
        // A WRONG password: had the proof been looked at first, it would be counted on the login lock.
        ...proofOf(bot.secret, 'a wrong password'),
      });

    expect(res.status).toBe(503);
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });
    expect(await failedPasswords(bot.userId)).toBe(0);
    // ...and the code is still good: it was never claimed.
    const retry = await request(bot.app)
      .put(`/api/connections/${bot.id}/account/key`)
      .set('Cookie', bot.cookie)
      .send({ apiKey: key, apiSecret: 'a-brand-new-valid-secret', ...proofOf(bot.secret) });
    expect(retry.status).toBe(200);
  });

  it('does not take a new key from another account, whatever it carries', async () => {
    const bot = await ownerWithBot();
    const key = await KEY_OF(bot.id);
    // The server no longer names this account (another one now, or none).
    const elsewhere = appFor(new Types.ObjectId().toString());

    const res = await request(elsewhere)
      .put(`/api/connections/${bot.id}/account/key`)
      .set('Cookie', bot.cookie)
      .send({ apiKey: key, apiSecret: 'a-brand-new-valid-secret', ...proofOf(bot.secret) });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });
    const entry = await waitForAuditEntry({
      action: 'connection.key_replace',
      actorUserId: bot.userId,
      outcome: 'failure',
    });
    expect(entry.metadata).toMatchObject({ reason: 'real_money_not_allowed' });
  });

  it('tells an account that is not the owner the same refusal whether or not the real market is switched on', async () => {
    const bot = await ownerWithBot();
    const key = await KEY_OF(bot.id);
    const notOwnerNoMarket = appFor(new Types.ObjectId().toString(), [adapterOf('testnet')]);

    const res = await request(notOwnerNoMarket)
      .put(`/api/connections/${bot.id}/account/key`)
      .set('Cookie', bot.cookie)
      .send({ apiKey: key, apiSecret: 'a-brand-new-valid-secret', ...proofOf(bot.secret) });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
  });

  it('is asked about a new account by its owner alone, with no password (nothing is written), and not at all by anyone else', async () => {
    const bot = await ownerWithBot();
    const newAccount = {
      exchange: 'binance',
      apiKey: 'another-valid-key',
      apiSecret: 'another-secret',
    };

    const owned = await request(bot.app)
      .post(`/api/connections/${bot.id}/account/check`)
      .set('Cookie', bot.cookie)
      .send(newAccount);
    expect(owned.status).toBe(200);
    expect(asked).toEqual({ testnet: 0, mainnet: 1 });

    asked.mainnet = 0;
    const refused = await request(appFor(new Types.ObjectId().toString()))
      .post(`/api/connections/${bot.id}/account/check`)
      .set('Cookie', bot.cookie)
      .send(newAccount);
    expect(refused.status).toBe(403);
    expect(asked.mainnet).toBe(0);
  });

  it('moves to another account only with the password and a code, and stays on the real market', async () => {
    const bot = await ownerWithBot();
    const shown = await request(bot.app)
      .get(`/api/connections/${bot.id}`)
      .set('Cookie', bot.cookie);
    const move = {
      exchange: 'binance',
      label: 'Another sub-account',
      subAccountRef: 'sub-other',
      apiKey: 'another-valid-key',
      apiSecret: 'another-secret',
      expectedAccount: shown.body.connection.account.token as string,
    };

    const without = await request(bot.app)
      .put(`/api/connections/${bot.id}/account`)
      .set('Cookie', bot.cookie)
      .send(move);
    expect(without.status).toBe(400);
    expect(without.body.error.code).toBe('REAL_MONEY_PROOF_REQUIRED');
    expect(asked.mainnet).toBe(0);

    const done = await request(bot.app)
      .put(`/api/connections/${bot.id}/account`)
      .set('Cookie', bot.cookie)
      .send({ ...move, ...proofOf(bot.secret) });
    expect(done.status).toBe(200);
    expect((await ConnectionModel.findById(bot.id).lean())?.account.network).toBe('mainnet');
    expect(asked.testnet).toBe(0);
  });

  describe('moving a bot of the real market', () => {
    /** A move that is well formed, for the bot, with the tag of the account it was shown. */
    const moveOf = async (bot: Awaited<ReturnType<typeof ownerWithBot>>) => {
      const shown = await request(bot.app)
        .get(`/api/connections/${bot.id}`)
        .set('Cookie', bot.cookie);
      return {
        exchange: 'binance',
        label: 'Another sub-account',
        subAccountRef: 'sub-other',
        apiKey: 'another-valid-key',
        apiSecret: 'another-secret',
        expectedAccount: shown.body.connection.account.token as string,
      };
    };
    const move = (
      app: ReturnType<typeof appFor>,
      bot: Awaited<ReturnType<typeof ownerWithBot>>,
      body: Record<string, unknown>,
    ) =>
      request(app).put(`/api/connections/${bot.id}/account`).set('Cookie', bot.cookie).send(body);

    it('is refused to every account but the owner, with the proof or without it, and nothing is asked', async () => {
      const bot = await ownerWithBot();
      const body = { ...(await moveOf(bot)), ...proofOf(bot.secret) };
      const elsewhere = appFor(new Types.ObjectId().toString());

      const res = await move(elsewhere, bot, body);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
      expect(asked).toEqual({ testnet: 0, mainnet: 0 });
      expect((await ConnectionModel.findById(bot.id).lean())?.account.subAccountRef).not.toBe(
        'sub-other',
      );
    });

    it('refuses a wrong password (counted on the login lock) and a wrong code, and asks the exchange of neither', async () => {
      const bot = await ownerWithBot();
      const base = await moveOf(bot);

      const password = await move(bot.app, bot, {
        ...base,
        ...proofOf(bot.secret, 'a wrong password'),
      });
      expect(password.status).toBe(400);
      expect(password.body.error.code).toBe('INCORRECT_PASSWORD');
      expect(await failedPasswords(bot.userId)).toBe(1);

      await forgetUsedCodes(bot.userId);
      const wrong = totpNow(bot.secret) === '000000' ? '000001' : '000000';
      const code = await move(bot.app, bot, {
        ...base,
        currentPassword: PASSWORD,
        twoFactorCode: wrong,
      });
      expect(code.status).toBe(400);
      expect(code.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
      expect(asked).toEqual({ testnet: 0, mainnet: 0 });
    });

    it('is refused for a key that is too broad, with its own code, and leaves the bot where it was', async () => {
      const bot = await ownerWithBot();
      const base = await moveOf(bot);
      const before = (await ConnectionModel.findById(bot.id).lean())?.account.exchangeUid;

      const res = await move(bot.app, bot, {
        ...base,
        apiKey: 'too-broad-key-of-the-new-account',
        ...proofOf(bot.secret),
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('KEY_TOO_BROAD');
      expect((await ConnectionModel.findById(bot.id).lean())?.account.exchangeUid).toBe(before);
      const entry = await waitForAuditEntry({
        action: 'connection.account_switch',
        actorUserId: bot.userId,
        outcome: 'failure',
      });
      expect(entry.metadata).toMatchObject({ reason: 'key_too_broad', network: 'mainnet' });
    });

    it('costs no password and no code when the strategy does not take the exchange: the cheap refusals come first', async () => {
      const bot = await ownerWithBot();
      const base = await moveOf(bot);

      const res = await move(bot.app, bot, {
        ...base,
        exchange: 'bybit',
        ...proofOf(bot.secret, 'a wrong password'),
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_NOT_SUPPORTED_BY_BOT');
      expect(await failedPasswords(bot.userId)).toBe(0);
    });

    it('answers 503, and spends no password and no code, when this server has no adapter for the real market', async () => {
      const bot = await ownerWithBot();
      const base = await moveOf(bot);
      const testnetOnly = appFor(bot.userId, [adapterOf('testnet')]);

      const res = await move(testnetOnly, bot, {
        ...base,
        ...proofOf(bot.secret, 'a wrong password'),
      });

      expect(res.status).toBe(503);
      expect(await failedPasswords(bot.userId)).toBe(0);
      expect(asked).toEqual({ testnet: 0, mainnet: 0 });
    });
  });

  it('is turned on again by its owner and by nobody else, while turning it off is always allowed', async () => {
    const bot = await ownerWithBot();
    const elsewhere = appFor(new Types.ObjectId().toString());
    const status = (app: ReturnType<typeof appFor>, to: 'active' | 'paused') =>
      request(app)
        .patch(`/api/connections/${bot.id}/status`)
        .set('Cookie', bot.cookie)
        .send({ status: to });

    expect((await status(elsewhere, 'paused')).status).toBe(200);
    const refused = await status(elsewhere, 'active');
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe('REAL_MONEY_NOT_ALLOWED');
    expect((await ConnectionModel.findById(bot.id).lean())?.status).toBe('paused');
    const entry = await AuditLogModel.findOne({
      action: 'connection.status_change',
      outcome: 'failure',
      actorUserId: bot.userId,
    });
    expect(entry?.metadata).toMatchObject({ reason: 'real_money_not_allowed' });

    expect((await status(bot.app, 'active')).status).toBe(200);
  });
});
