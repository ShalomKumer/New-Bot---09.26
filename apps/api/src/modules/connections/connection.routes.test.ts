import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { createApp } from '../../app.js';
import {
  ExchangeAdapterError,
  type ExchangeKeyInfo,
  type ExchangeKeyVerifier,
} from '../../exchanges/adapter.js';
import {
  decryptSecret,
  loadEncryptionKey,
  type EncryptedSecret,
} from '../../platform/crypto/secret-box.js';
import {
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
  ACCEPTED_LEGAL,
  RISK_ACCEPTED,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BotModel } from '../bots/bot.model.js';
import { ConsentModel } from '../legal/consent.model.js';
import { UserModel } from '../users/user.model.js';
import { ConnectionModel } from './connection.model.js';
import type { SymbolMarket } from '../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();

let exchangeCalls = 0;

/**
 * A fake Binance adapter, keyed entirely off the `apiKey` value so every test
 * can pick its own outcome without shared mutable state:
 * - "withdraw-key"     -> canTrade + canWithdraw (must be refused)
 * - "no-trade-key"     -> neither permission (must be refused)
 * - "throws-key"       -> the exchange itself rejects the key (adapter throws)
 * - "unreachable-key"  -> the exchange could not be reached (typed, retryable)
 * - "missing-id-key"   -> a broken adapter that does not say whose key this is
 * - "long-id-key"      -> a broken adapter whose account id is far too long
 * - "padded-id-key"    -> reports the same account as "shared-key", id padded with spaces
 * - "number-id-key"    -> a broken adapter whose account id is not even a string
 * - "max-id-key"       -> an account id of exactly the longest length allowed (64)
 * - "<key>-rotated"   -> a second key of the same account as "<key>" (same id) - what a user gets
 *                        when they create a new key for the sub-account they already connected
 * - "<key>-withdraw-rotated" -> the same account as "<key>", but this key CAN withdraw
 * - anything else      -> a normal trade-only key
 *
 * The account id the "exchange" reports is derived from the key, so two different keys are two
 * different sub-accounts and the same key is always the same one - like a real exchange.
 * `exchangeCalls` counts every question asked, so a test can prove the exchange was never asked.
 */
const fakeBinanceAdapter: ExchangeKeyVerifier & SymbolMarket = {
  id: 'binance',
  network: 'testnet',
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => {
    exchangeCalls += 1;
    if (apiKey === 'throws-key') throw new Error('exchange says: nope (raw internal detail)');
    if (apiKey === 'account-closes-key') {
      // The account is claimed for deletion while the exchange is being asked.
      await UserModel.updateMany({ role: 'user' }, { $set: { status: 'closing' } });
    }
    if (apiKey === 'unreachable-key') throw new ExchangeAdapterError('unreachable');
    if (apiKey === 'missing-id-key') return { accountId: '  ', canTrade: true, canWithdraw: false };
    if (apiKey === 'long-id-key') {
      return { accountId: 'x'.repeat(65), canTrade: true, canWithdraw: false };
    }
    if (apiKey === 'number-id-key') {
      return { accountId: 42 as unknown as string, canTrade: true, canWithdraw: false };
    }
    if (apiKey === 'max-id-key') {
      return { accountId: 'y'.repeat(64), canTrade: true, canWithdraw: false };
    }
    if (apiKey === 'silent-withdraw-key') {
      // An adapter that does not say whether the key can withdraw has not verified the rule.
      return { accountId: 'uid-silent', canTrade: true } as unknown as ExchangeKeyInfo;
    }
    if (apiKey === 'padded-id-key') {
      return { accountId: '  uid-of-shared-key  ', canTrade: true, canWithdraw: false };
    }
    const sameAccountWithdraw = /^(.+?)-withdraw-rotated$/.exec(apiKey)?.[1];
    if (sameAccountWithdraw !== undefined) {
      return { accountId: `uid-of-${sameAccountWithdraw}`, canTrade: true, canWithdraw: true };
    }
    const accountId = `uid-of-${/^(.+?)(?:-rotated)+$/.exec(apiKey)?.[1] ?? apiKey}`;
    if (apiKey === 'withdraw-key') return { accountId, canTrade: true, canWithdraw: true };
    if (apiKey === 'no-trade-key') return { accountId, canTrade: false, canWithdraw: false };
    return { accountId, canTrade: true, canWithdraw: false };
  },
};

const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [fakeBinanceAdapter],
});

/**
 * A second exchange, so a bot can be moved from one to the other. Its account ids are its own:
 * the same key names an account on each exchange, and they are two different accounts.
 */
const fakeBybitAdapter: ExchangeKeyVerifier & SymbolMarket = {
  id: 'bybit',
  network: 'testnet',
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => {
    exchangeCalls += 1;
    return {
      accountId: `uid-of-${apiKey}`,
      canTrade: true,
      canWithdraw: apiKey === 'withdraw-key',
    };
  },
};

const appWithTwoExchanges = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [fakeBinanceAdapter, fakeBybitAdapter],
});

/** No adapters registered at all - exercises the "not available yet" path. */
const appWithNoAdapters = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
});

const PASSWORD = 'correct horse battery staple';

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

/** Every product route requires a verified email, so registering for a test
 * marks the account verified directly in the DB - exactly like email
 * verification itself would, minus the token round-trip. */
const registerUser = async (email: string, displayName = 'Shalom') => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName, legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieHeader(res), userId };
};

const registerAdmin = async (email = 'admin@example.com') => {
  const { cookie, userId } = await registerUser(email, 'Admin');
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  // Admin routes want two-factor on (requireRole): the account is left the way the product leaves it.
  await enableTwoFactorFor(userId, env);
  return { cookie, userId };
};

let botCounter = 0;

/** A published, active strategy. `supportedExchanges` defaults to binance only. */
const createActiveBot = async (
  adminCookie: string,
  overrides: Record<string, unknown> = {},
  /** The site it is published on: it must have a market of every exchange the strategy runs on. */
  on = app,
) => {
  botCounter += 1;
  const created = await request(on)
    .post('/api/admin/bots')
    .set('Cookie', adminCookie)
    .send({
      key: `bot-${botCounter}`,
      name: `Bot ${botCounter}`,
      symbol: 'BTCUSDT',
      timeframe: '1D',
      ...overrides,
    });
  expect(created.status).toBe(201);
  const activated = await request(on)
    .patch(`/api/admin/bots/${created.body.bot.id}/status`)
    .set('Cookie', adminCookie)
    .send({ status: 'active' });
  expect(activated.status).toBe(200);
  return created.body.bot;
};

let keyCounter = 0;

/** A different sub-account every call, unless the test names the key: the fake derives the uid from it. */
const startBody = (botId: string, overrides: Record<string, unknown> = {}) => {
  keyCounter += 1;
  return {
    botId,
    exchange: 'binance',
    label: 'BTC bot sub-account',
    subAccountRef: `sub-${keyCounter}`,
    apiKey: `a-valid-looking-key-${keyCounter}`,
    apiSecret: 'a-valid-looking-secret',
    riskAccepted: RISK_ACCEPTED,
    mode: 'manual',
    ...overrides,
  };
};

const startBot = (
  cookie: string,
  botId: string,
  overrides: Record<string, unknown> = {},
  targetApp: typeof app = app,
) =>
  request(targetApp)
    .post('/api/connections')
    .set('Cookie', cookie)
    .send(startBody(botId, overrides));

/** A user with a running bot - the usual starting point for the tests after creation. */
const setupRunningBot = async () => {
  const { cookie: admin } = await registerAdmin();
  const { cookie: user, userId } = await registerUser('shalom@example.com');
  const bot = await createActiveBot(admin);
  const created = await startBot(user, bot.id);
  expect(created.status).toBe(201);
  return { admin, user, userId, bot, connection: created.body.connection };
};

const SECRET_LOOKING = /ciphertext|apiKeyEncrypted|apiSecretEncrypted|exchangeUid|uid-of-/;

describe('POST /api/connections - starting a bot', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app)
      .post('/api/connections')
      .send(startBody('507f1f77bcf86cd799439011'));
    expect(res.status).toBe(401);
  });

  it('refuses a signed-in user whose email is not verified', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'unverified@example.com',
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });

    const res2 = await startBot(cookieHeader(res), '507f1f77bcf86cd799439011');

    expect(res2.status).toBe(403);
    expect(res2.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('verifies the key, stores the bot and its sub-account in one go, and never returns a secret', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user, userId } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);

    const res = await startBot(user, bot.id, {
      label: 'My BTC sub-account',
      subAccountRef: 'sub-main',
      apiKey: 'a-valid-looking-key',
    });

    expect(res.status).toBe(201);
    expect(res.body.connection).toMatchObject({ botId: bot.id, status: 'active' });
    expect(res.body.connection.account).toEqual({
      exchange: 'binance',
      network: 'testnet',
      label: 'My BTC sub-account',
      subAccountRef: 'sub-main',
      isUsable: true,
      token: expect.stringMatching(/^[0-9a-f]{32}$/),
    });
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_LOOKING);
    expect(JSON.stringify(res.body)).not.toContain('a-valid-looking-key');

    const stored = await ConnectionModel.findById(res.body.connection.id).select(
      '+account.apiKeyEncrypted +account.apiSecretEncrypted',
    );
    expect(stored?.account.exchangeUid).toBe('uid-of-a-valid-looking-key');
    expect(stored?.account.permissions).toMatchObject({ canTrade: true, canWithdraw: false });
    expect(JSON.stringify(stored?.account.apiKeyEncrypted)).not.toContain('a-valid-looking-key');
    expect(JSON.stringify(stored?.account.apiSecretEncrypted)).not.toContain(
      'a-valid-looking-secret',
    );

    await waitForAuditCount({ action: 'connection.create', actorUserId: userId }, 1);
  });

  it('trims a key pasted with stray whitespace, so what is verified is what is stored', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);

    const res = await startBot(user, bot.id, {
      apiKey: '  a-valid-looking-key\n',
      apiSecret: ' a-valid-looking-secret ',
    });

    expect(res.status).toBe(201);
    const id = res.body.connection.id as string;
    const stored = await ConnectionModel.findById(id).select(
      '+account.apiKeyEncrypted +account.apiSecretEncrypted',
    );
    // The fake derives the id from the key it was given: no padding reached the adapter.
    expect(stored?.account.exchangeUid).toBe('uid-of-a-valid-looking-key');
    // And what is stored, once decrypted, is the trimmed key and secret - the very values the
    // exchange verified, so a later signed order is signed with a secret that works.
    const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
    expect(
      decryptSecret(
        encryptionKey,
        stored!.account.apiKeyEncrypted as EncryptedSecret,
        `connection:${id}:account.apiKeyEncrypted`,
      ),
    ).toBe('a-valid-looking-key');
    expect(
      decryptSecret(
        encryptionKey,
        stored!.account.apiSecretEncrypted as EncryptedSecret,
        `connection:${id}:account.apiSecretEncrypted`,
      ),
    ).toBe('a-valid-looking-secret');
  });

  it('binds each encrypted value to its own bot and field', async () => {
    const { connection } = await setupRunningBot();
    const stored = await ConnectionModel.findById(connection.id).select('+account.apiKeyEncrypted');
    const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
    const secret = stored!.account.apiKeyEncrypted as EncryptedSecret;

    expect(() =>
      decryptSecret(
        encryptionKey,
        secret,
        `connection:${connection.id}:account.apiSecretEncrypted`,
      ),
    ).toThrow();
    expect(() =>
      decryptSecret(
        encryptionKey,
        secret,
        `connection:${new Types.ObjectId().toString()}:account.apiKeyEncrypted`,
      ),
    ).toThrow();
  });

  describe('a key the site must not keep', () => {
    const setup = async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user, userId } = await registerUser('shalom@example.com');
      const bot = await createActiveBot(admin);
      return { user, userId, bot };
    };

    it('refuses a key with withdrawal permission, saves nothing, and records it', async () => {
      const { user, userId, bot } = await setup();

      const res = await startBot(user, bot.id, { apiKey: 'withdraw-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
      expect(await ConnectionModel.countDocuments()).toBe(0);
      await waitForAuditEntry({
        action: 'connection.create',
        outcome: 'failure',
        actorUserId: userId,
        'metadata.reason': 'withdrawal_permission',
      });
    });

    it('refuses a key when the adapter does not say whether it can withdraw', async () => {
      const { user, bot } = await setup();

      const res = await startBot(user, bot.id, { apiKey: 'silent-withdraw-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
      expect(await ConnectionModel.countDocuments()).toBe(0);
    });

    it('refuses a key that cannot trade', async () => {
      const { user, bot } = await setup();

      const res = await startBot(user, bot.id, { apiKey: 'no-trade-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_KEY_REJECTED');
      expect(await ConnectionModel.countDocuments()).toBe(0);
    });

    it("never leaks the exchange's own error text when it rejects the key", async () => {
      const { user, bot } = await setup();

      const res = await startBot(user, bot.id, { apiKey: 'throws-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_KEY_REJECTED');
      expect(JSON.stringify(res.body)).not.toContain('raw internal detail');
      expect(await ConnectionModel.countDocuments()).toBe(0);
    });

    it('answers a retryable 503, not a 422, when the exchange is merely unreachable', async () => {
      const { user, bot } = await setup();

      const res = await startBot(user, bot.id, { apiKey: 'unreachable-key' });

      expect(res.status).toBe(503);
      expect(await ConnectionModel.countDocuments()).toBe(0);
    });

    it('answers 503 when no adapter is registered for the exchange yet', async () => {
      const { user, bot } = await setup();

      const res = await startBot(user, bot.id, {}, appWithNoAdapters);

      expect(res.status).toBe(503);
      expect(await ConnectionModel.countDocuments()).toBe(0);
    });

    it.each(['missing-id-key', 'long-id-key', 'number-id-key'])(
      'refuses an adapter answer with no usable account id (%s), and saves nothing',
      async (apiKey) => {
        const { user, bot } = await setup();

        const res = await startBot(user, bot.id, { apiKey });

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('EXCHANGE_KEY_REJECTED');
        expect(await ConnectionModel.countDocuments()).toBe(0);
      },
    );

    it('accepts an account id of exactly the longest length allowed', async () => {
      const { user, bot } = await setup();

      expect((await startBot(user, bot.id, { apiKey: 'max-id-key' })).status).toBe(201);
    });
  });

  describe('a request that cannot succeed never reaches the exchange', () => {
    const expectNoExchangeCall = async (send: () => Promise<request.Response>) => {
      const before = exchangeCalls;
      const res = await send();
      expect(exchangeCalls).toBe(before);
      return res;
    };

    it('404s for a strategy that does not exist', async () => {
      const { cookie: user } = await registerUser('shalom@example.com');

      const res = await expectNoExchangeCall(() => startBot(user, '507f1f77bcf86cd799439011'));

      expect(res.status).toBe(404);
    });

    it('refuses a strategy that is not active (draft)', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user } = await registerUser('shalom@example.com');
      const draft = await request(app)
        .post('/api/admin/bots')
        .set('Cookie', admin)
        .send({ key: 'draft-bot', name: 'Draft', symbol: 'BTCUSDT', timeframe: '1D' });

      const res = await expectNoExchangeCall(() => startBot(user, draft.body.bot.id));

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('BOT_NOT_ACTIVE');
    });

    it('refuses an exchange the strategy does not support', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user } = await registerUser('shalom@example.com');
      const bot = await createActiveBot(
        admin,
        { supportedExchanges: ['bybit'] },
        appWithTwoExchanges,
      );

      const res = await expectNoExchangeCall(() => startBot(user, bot.id));

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_NOT_SUPPORTED_BY_BOT');
    });

    it('refuses a second bot on the same strategy', async () => {
      const { user, bot } = await setupRunningBot();

      const res = await expectNoExchangeCall(() => startBot(user, bot.id));

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ALREADY_CONNECTED_TO_BOT');
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });
  });

  describe('one sub-account runs one bot, whatever it is called', () => {
    it('refuses the same sub-account on a second strategy of the same user', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user } = await registerUser('shalom@example.com');
      const first = await createActiveBot(admin);
      const second = await createActiveBot(admin);
      expect((await startBot(user, first.id, { apiKey: 'shared-key' })).status).toBe(201);

      // Same key, so the exchange says it is the same account - however it was typed.
      const res = await startBot(user, second.id, {
        apiKey: 'shared-key',
        label: 'Another name',
        subAccountRef: 'a-completely-different-reference',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });

    it('refuses a sub-account another user runs, tells them nothing, and leaves theirs alone', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: alice, userId: aliceId } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob, userId: bobId } = await registerUser('bob@example.com', 'Bob');
      const bot = await createActiveBot(admin);
      const first = await startBot(alice, bot.id, {
        apiKey: 'shared-key',
        label: 'Alices private label',
      });
      expect(first.status).toBe(201);

      const res = await startBot(bob, bot.id, {
        apiKey: 'shared-key',
        subAccountRef: 'bobs-spelling-of-it',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
      const text = JSON.stringify(res.body);
      expect(text).not.toContain('Alice');
      expect(text).not.toContain('alice@example.com');
      expect(await ConnectionModel.countDocuments({ userId: bobId })).toBe(0);
      const alices = await ConnectionModel.find({ userId: aliceId });
      expect(alices.map((c) => c.id)).toEqual([first.body.connection.id]);
      await waitForAuditEntry({
        action: 'connection.create',
        outcome: 'failure',
        actorUserId: bobId,
        'metadata.reason': 'sub_account_already_connected',
      });
    });

    it('treats an id that differs only by padding as the same sub-account', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const bot = await createActiveBot(admin);
      expect((await startBot(alice, bot.id, { apiKey: 'shared-key' })).status).toBe(201);

      const res = await startBot(bob, bot.id, { apiKey: 'padded-id-key' });

      expect(res.status).toBe(409);
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });

    it('does not call any other duplicate "you already run this strategy"', async () => {
      // A database that still carries an index the models gave up (say, not yet migrated) can
      // answer with a duplicate that has nothing to do with this user's strategies.
      const { cookie: admin } = await registerAdmin();
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const bot = await createActiveBot(admin);
      await ConnectionModel.collection.createIndex(
        { 'account.subAccountRef': 1 },
        { unique: true, name: 'stale-test-index' },
      );
      try {
        expect((await startBot(alice, bot.id, { subAccountRef: 'same-ref' })).status).toBe(201);

        const res = await startBot(bob, bot.id, { subAccountRef: 'same-ref' });

        expect(res.status).toBe(500);
        expect(res.body.error.code).not.toBe('ALREADY_CONNECTED_TO_BOT');
        expect(res.body.error.code).not.toBe('EXCHANGE_ACCOUNT_TAKEN');
      } finally {
        await ConnectionModel.collection.dropIndex('stale-test-index');
      }
    });

    it('lets exactly one of two simultaneous requests for one sub-account win', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const bot = await createActiveBot(admin);

      const [a, b] = await Promise.all([
        startBot(alice, bot.id, { apiKey: 'shared-key' }),
        startBot(bob, bot.id, { apiKey: 'shared-key' }),
      ]);

      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });

    it('treats its own double submit (same key, same strategy) as "already running", not as a key held elsewhere', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user, userId } = await registerUser('shalom@example.com');
      const bot = await createActiveBot(admin);

      const [a, b] = await Promise.all([
        startBot(user, bot.id, { apiKey: 'double-click-key' }),
        startBot(user, bot.id, { apiKey: 'double-click-key' }),
      ]);

      const loser = a.status === 201 ? b : a;
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(loser.body.error.code).toBe('ALREADY_CONNECTED_TO_BOT');
      expect(await ConnectionModel.countDocuments()).toBe(1);
      // Absence cannot be waited for, so wait for the winner's own entry - written in the same
      // breath as the loser's would be - and only then look for the one that must not exist.
      await waitForAuditCount(
        { action: 'connection.create', outcome: 'success', actorUserId: userId },
        1,
      );
      expect(
        await AuditLogModel.countDocuments({
          action: 'connection.create',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'sub_account_already_connected',
        }),
      ).toBe(0);
    });

    it('lets exactly one of two simultaneous requests for one strategy win', async () => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user } = await registerUser('shalom@example.com');
      const bot = await createActiveBot(admin);

      const [a, b] = await Promise.all([startBot(user, bot.id), startBot(user, bot.id)]);

      const loser = a.status === 201 ? b : a;
      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(loser.body.error.code).toBe('ALREADY_CONNECTED_TO_BOT');
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });
  });

  it('rejects malformed input', async () => {
    const { cookie: user } = await registerUser('shalom@example.com');
    const botId = '507f1f77bcf86cd799439011';
    const bodies = [
      {},
      { ...startBody(botId), botId: 'not-an-id' },
      { ...startBody(botId), exchange: 'coinbase' },
      { ...startBody(botId), label: '' },
      { ...startBody(botId), subAccountRef: '' },
      { ...startBody(botId), apiKey: 'short' },
      { ...startBody(botId), apiSecret: 'short' },
      // The old two-step shape, and fields only the server decides.
      { ...startBody(botId), exchangeAccountId: '507f1f77bcf86cd799439012' },
      { ...startBody(botId), exchangeUid: 'uid-chosen-by-the-client' },
      { ...startBody(botId), permissions: { canWithdraw: false } },
      { ...startBody(botId), status: 'paused' },
      // The mode is not preselected: a start that names none is not made.
      { ...startBody(botId), mode: undefined },
    ];
    for (const body of bodies) {
      const res = await request(app).post('/api/connections').set('Cookie', user).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('rejects a non-JSON body', async () => {
    const { cookie: user } = await registerUser('shalom@example.com');
    const res = await request(app)
      .post('/api/connections')
      .set('Cookie', user)
      .set('Content-Type', 'text/plain')
      .send('botId=x');
    expect(res.status).toBe(415);
  });
});

describe('a malformed or foreign id on every owner route', () => {
  it.each([
    ['GET', (id: string) => request(app).get(`/api/connections/${id}`)],
    [
      'PATCH status',
      (id: string) =>
        request(app).patch(`/api/connections/${id}/status`).send({ status: 'paused' }),
    ],
    ['DELETE', (id: string) => request(app).delete(`/api/connections/${id}`)],
    [
      'PUT key',
      (id: string) =>
        request(app)
          .put(`/api/connections/${id}/account/key`)
          .send({ apiKey: 'a-brand-new-key', apiSecret: 'a-brand-new-secret' }),
    ],
    [
      'POST account check',
      (id: string) =>
        request(app).post(`/api/connections/${id}/account/check`).send({
          exchange: 'binance',
          apiKey: 'a-brand-new-key',
          apiSecret: 'a-brand-new-secret',
        }),
    ],
    [
      'PUT account',
      (id: string) =>
        request(app)
          .put(`/api/connections/${id}/account`)
          .send({
            exchange: 'binance',
            label: 'Another sub-account',
            subAccountRef: 'another-sub',
            apiKey: 'a-brand-new-key',
            apiSecret: 'a-brand-new-secret',
            expectedAccount: 'a'.repeat(32),
          }),
    ],
  ])("%s answers 404, never 403, for an id that is not the caller's", async (_name, call) => {
    const { connection } = await setupRunningBot();
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

    for (const id of ['not-an-id', '507f1f77bcf86cd799439011', connection.id as string]) {
      const res = await call(id).set('Cookie', bob);
      expect(res.status, id).toBe(404);
    }
    expect(await ConnectionModel.countDocuments()).toBe(1);
  });
});

describe('GET /api/connections and /:id', () => {
  it("only ever lists the caller's own connections", async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const bot = await createActiveBot(admin);
    await startBot(alice, bot.id, { label: 'Alices account' });
    await startBot(bob, bot.id, { label: 'Bobs account' });

    const res = await request(app).get('/api/connections').set('Cookie', alice);

    expect(res.status).toBe(200);
    expect(res.body.connections).toHaveLength(1);
    expect(res.body.connections[0].account.label).toBe('Alices account');
  });

  it("404s for another user's connection", async () => {
    const { connection } = await setupRunningBot();
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

    const res = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', bob);

    expect(res.status).toBe(404);
  });
});

describe('the summaries inside a connection', () => {
  const setBotStatus = (adminCookie: string, botId: string, status: string) =>
    request(app)
      .patch(`/api/admin/bots/${botId}/status`)
      .set('Cookie', adminCookie)
      .send({ status });

  /** Every route that answers with a connection, for one running bot. */
  const everyAnswer = async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin, { name: 'BTC 1D · Strategy 1' });
    const created = await startBot(user, bot.id, {
      label: 'My account',
      subAccountRef: 'sub-main',
    });
    const id = created.body.connection.id as string;
    const fetched = await request(app).get(`/api/connections/${id}`).set('Cookie', user);
    const listed = await request(app).get('/api/connections').set('Cookie', user);
    const toggled = await request(app)
      .patch(`/api/connections/${id}/status`)
      .set('Cookie', user)
      .send({ status: 'paused' });
    return {
      bot,
      connections: [
        created.body.connection,
        fetched.body.connection,
        listed.body.connections[0],
        toggled.body.connection,
      ],
    };
  };

  it('names the strategy on every answer - and nothing more', async () => {
    const { bot, connections } = await everyAnswer();

    const expected = {
      id: bot.id,
      name: 'BTC 1D · Strategy 1',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      status: 'active',
      // The page that moves a bot offers these - the catalog lists active strategies only.
      supportedExchanges: ['binance'],
    };
    for (const connection of connections) expect(connection.bot).toEqual(expected);
  });

  it('describes the sub-account on every answer - and nothing more', async () => {
    const { connections } = await everyAnswer();

    for (const connection of connections) {
      expect(connection.account).toEqual({
        exchange: 'binance',
        network: 'testnet',
        label: 'My account',
        subAccountRef: 'sub-main',
        isUsable: true,
        token: expect.stringMatching(/^[0-9a-f]{32}$/),
      });
      expect(JSON.stringify(connection)).not.toMatch(SECRET_LOOKING);
    }
  });

  it('never carries the webhook secret or who created the strategy', async () => {
    const { user } = await setupRunningBot();

    const res = await request(app).get('/api/connections').set('Cookie', user);

    expect(Object.keys(res.body.connections[0].bot).sort()).toEqual([
      'id',
      'name',
      'status',
      'supportedExchanges',
      'symbol',
      'timeframe',
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/webhookSecret|createdBy|"key"/);
  });

  it.each(['paused', 'retired'] as const)(
    'still names a strategy an admin switched to %s, and says so',
    async (status) => {
      const { admin, user, bot } = await setupRunningBot();
      await setBotStatus(admin, bot.id, status);

      const res = await request(app).get('/api/connections').set('Cookie', user);

      expect(res.body.connections[0].bot).toMatchObject({ name: bot.name, status });
    },
  );

  it('returns bot: null, not an error, when the strategy document is gone', async () => {
    const { userId, cookie: user } = await registerUser('shalom@example.com');
    await ConnectionModel.create({
      userId,
      botId: new Types.ObjectId(),
      account: connectionAccountFixture(),
    });

    const res = await request(app).get('/api/connections').set('Cookie', user);

    expect(res.status).toBe(200);
    expect(res.body.connections).toHaveLength(1);
    expect(res.body.connections[0].bot).toBeNull();
  });

  it('gives each connection its own strategy', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const first = await createActiveBot(admin);
    const second = await createActiveBot(admin);
    await startBot(user, first.id);
    await startBot(user, second.id);

    const res = await request(app).get('/api/connections').set('Cookie', user);

    const names = res.body.connections.map((c: { bot: { name: string } }) => c.bot.name);
    expect(names.sort()).toEqual([first.name, second.name].sort());
  });
});

describe('the sub-account name', () => {
  // The route that renamed a bot's sub-account was removed in stage 4: the name is a label set when
  // the bot is made and when its account is switched (`docs/design/trading.md`).
  it('can no longer be changed on its own: there is no such route, and nothing is written', async () => {
    const { user, connection } = await setupRunningBot();

    const res = await request(app)
      .patch(`/api/connections/${connection.id}/account`)
      .set('Cookie', user)
      .send({ label: 'Renamed' });

    expect(res.status).toBe(404);
    expect((await ConnectionModel.findById(connection.id))?.account.label).toBe(
      'BTC bot sub-account',
    );
  });
});

describe('PUT /api/connections/:id/account/key - replacing the key behind a bot', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const replace = (
    cookie: string,
    id: string,
    body: Record<string, unknown> = {},
    targetApp: typeof app = app,
  ) =>
    request(targetApp)
      .put(`/api/connections/${id}/account/key`)
      .set('Cookie', cookie)
      .send({ apiKey: 'a-valid-looking-key-rotated', apiSecret: 'a-new-looking-secret', ...body });

  /** A running bot whose key is `a-valid-looking-key`, so `<that>-rotated` is its second key. */
  const setupBotWithKey = async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user, userId } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const created = await startBot(user, bot.id, { apiKey: 'a-valid-looking-key' });
    expect(created.status).toBe(201);
    return { admin, user, userId, bot, connection: created.body.connection };
  };

  const storedKeys = async (id: string) => {
    const stored = await ConnectionModel.findById(id).select(
      '+account.apiKeyEncrypted +account.apiSecretEncrypted',
    );
    const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
    return {
      stored: stored!,
      apiKey: decryptSecret(
        encryptionKey,
        stored!.account.apiKeyEncrypted as EncryptedSecret,
        `connection:${id}:account.apiKeyEncrypted`,
      ),
      apiSecret: decryptSecret(
        encryptionKey,
        stored!.account.apiSecretEncrypted as EncryptedSecret,
        `connection:${id}:account.apiSecretEncrypted`,
      ),
    };
  };

  const expectOldKeyKept = async (id: string) => {
    const { apiKey, apiSecret } = await storedKeys(id);
    expect(apiKey).toBe('a-valid-looking-key');
    expect(apiSecret).toBe('a-valid-looking-secret');
  };

  it('refuses a signed-in user whose email is not verified, and does not ask the exchange', async () => {
    const { connection } = await setupBotWithKey();
    const registered = await request(app).post('/api/auth/register').send({
      email: 'unverified@example.com',
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });

    const before = exchangeCalls;
    const res = await replace(cookieHeader(registered), connection.id);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(exchangeCalls).toBe(before);
    await expectOldKeyKept(connection.id);
  });

  it('requires a signed-in user', async () => {
    const { connection } = await setupBotWithKey();

    const res = await request(app)
      .put(`/api/connections/${connection.id}/account/key`)
      .send({ apiKey: 'a-valid-looking-key-rotated', apiSecret: 'a-new-looking-secret' });

    expect(res.status).toBe(401);
    await expectOldKeyKept(connection.id);
  });

  it('stores the new key and secret - both, encrypted, bound to this bot - and says nothing of them', async () => {
    const { user, userId, connection } = await setupBotWithKey();

    const res = await replace(user, connection.id);

    expect(res.status).toBe(200);
    expect(res.body.connection.id).toBe(connection.id);
    expect(res.body.connection.account).toEqual({
      exchange: 'binance',
      network: 'testnet',
      label: 'BTC bot sub-account',
      subAccountRef: connection.account.subAccountRef,
      isUsable: true,
      // Replacing a key is not moving the bot: the tag of the account stays.
      token: connection.account.token,
    });
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_LOOKING);
    expect(JSON.stringify(res.body)).not.toContain('a-valid-looking-key-rotated');
    expect(JSON.stringify(res.body)).not.toContain('a-new-looking-secret');

    const { stored, apiKey, apiSecret } = await storedKeys(connection.id);
    expect(apiKey).toBe('a-valid-looking-key-rotated');
    expect(apiSecret).toBe('a-new-looking-secret');
    expect(JSON.stringify(stored.account.apiKeyEncrypted)).not.toContain('rotated');
    expect(stored.account.exchangeUid).toBe('uid-of-a-valid-looking-key');
    expect(stored.account.permissions).toMatchObject({ canTrade: true, canWithdraw: false });
    await waitForAuditCount(
      { action: 'connection.key_replace', actorUserId: userId, targetId: connection.id },
      1,
    );
  });

  it('trims a key pasted with stray whitespace, so what is verified is what is stored', async () => {
    const { user, connection } = await setupBotWithKey();

    const res = await replace(user, connection.id, {
      apiKey: '  a-valid-looking-key-rotated\n',
      apiSecret: ' a-new-looking-secret ',
    });

    expect(res.status).toBe(200);
    const { apiKey, apiSecret } = await storedKeys(connection.id);
    expect(apiKey).toBe('a-valid-looking-key-rotated');
    expect(apiSecret).toBe('a-new-looking-secret');
  });

  it.each(['active', 'paused'] as const)(
    'leaves a %s bot exactly as it was - only its owner turns it on or off',
    async (status) => {
      const { user, connection } = await setupBotWithKey();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        {
          $set: { status, ...(status === 'paused' ? { pauseReason: 'strategy_deactivated' } : {}) },
        },
      );

      const res = await replace(user, connection.id);

      expect(res.status).toBe(200);
      const after = await ConnectionModel.findById(connection.id);
      expect(after?.status).toBe(status);
      expect(after?.pauseReason).toBe(status === 'paused' ? 'strategy_deactivated' : undefined);
    },
  );

  it('works for a bot whose strategy has since been switched off - the key is the owner’s to keep current', async () => {
    const { admin, user, bot, connection } = await setupBotWithKey();
    await request(app)
      .patch(`/api/admin/bots/${bot.id}/status`)
      .set('Cookie', admin)
      .send({ status: 'paused' });

    const res = await replace(user, connection.id);

    expect(res.status).toBe(200);
    expect((await ConnectionModel.findById(connection.id))?.status).toBe('paused');
  });

  it('brings an account the exchange stopped accepting back to usable, once the new key is verified', async () => {
    const { user, connection } = await setupBotWithKey();
    const marked = new Date('2026-01-01T00:00:00Z');
    await ConnectionModel.updateOne(
      { _id: connection.id },
      { $set: { status: 'paused', 'account.isUsable': false, 'account.lastErrorAt': marked } },
    );

    const res = await replace(user, connection.id);

    expect(res.status).toBe(200);
    expect(res.body.connection.account.isUsable).toBe(true);
    const after = await ConnectionModel.findById(connection.id);
    expect(after?.account.isUsable).toBe(true);
    expect(after?.account.lastVerifiedAt?.getTime()).toBeGreaterThan(marked.getTime());
    // The bot's own status is not touched: whoever paused it turns it on.
    expect(after?.status).toBe('paused');
  });

  describe('a bot the system stopped for its key stays off', () => {
    it('keeps a bot stopped for its key paused, with its reason, once the new key is accepted', async () => {
      const { user, connection } = await setupBotWithKey();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        { $set: { status: 'paused', pauseReason: 'key_rejected', 'account.isUsable': false } },
      );

      const res = await replace(user, connection.id);

      expect(res.status).toBe(200);
      expect(res.body.connection.status).toBe('paused');
      expect(res.body.connection.pauseReason).toBe('key_rejected');
      const after = await ConnectionModel.findById(connection.id);
      expect(after).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
      expect(after?.account.isUsable).toBe(true);
    });

    it('stops a bot that is still active with its account marked unusable - what a refused order left before - and does not let the new key start it', async () => {
      const { user, userId, connection } = await setupBotWithKey();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        { $set: { 'account.isUsable': false } },
      );

      const res = await replace(user, connection.id);

      expect(res.status).toBe(200);
      const after = await ConnectionModel.findById(connection.id);
      expect(after).toMatchObject({ status: 'paused', pauseReason: 'key_rejected' });
      expect(after?.account.isUsable).toBe(true);
      await waitForAuditEntry({
        action: 'connection.key_replace',
        actorUserId: userId,
        targetId: connection.id,
        'metadata.paused': true,
      });
    });

    it('leaves a healthy active bot active, with no pause reason', async () => {
      const { user, connection } = await setupBotWithKey();

      const res = await replace(user, connection.id);

      expect(res.status).toBe(200);
      const after = await ConnectionModel.findById(connection.id);
      expect(after?.status).toBe('active');
      expect(after?.pauseReason).toBeUndefined();
    });

    it('leaves a disabled bot disabled', async () => {
      const { user, connection } = await setupBotWithKey();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        { $set: { status: 'disabled', 'account.isUsable': false } },
      );

      const res = await replace(user, connection.id);

      expect(res.status).toBe(200);
      expect((await ConnectionModel.findById(connection.id))?.status).toBe('disabled');
    });
  });

  it('does not make a still-failing key look fixed: a refused key leaves an unusable account unusable', async () => {
    const { user, connection } = await setupBotWithKey();
    await ConnectionModel.updateOne(
      { _id: connection.id },
      { $set: { 'account.isUsable': false } },
    );

    const res = await replace(user, connection.id, { apiKey: 'throws-key' });

    expect(res.status).toBe(422);
    expect((await ConnectionModel.findById(connection.id))?.account.isUsable).toBe(false);
    await expectOldKeyKept(connection.id);
  });

  describe('a key for another sub-account is refused', () => {
    it('422s with its own code, and leaves the old key in place', async () => {
      const { user, userId, connection } = await setupBotWithKey();

      const res = await replace(user, connection.id, { apiKey: 'a-key-of-another-account' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_MISMATCH');
      await expectOldKeyKept(connection.id);
      await waitForAuditEntry({
        action: 'connection.key_replace',
        outcome: 'failure',
        actorUserId: userId,
        'metadata.reason': 'different_sub_account',
      });
    });

    it('answers the same whether that other sub-account is free or run by someone else', async () => {
      const { admin, user, connection } = await setupBotWithKey();
      const free = await replace(user, connection.id, { apiKey: 'a-key-of-a-free-account' });

      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const otherBot = await createActiveBot(admin);
      expect(
        (await startBot(bob, otherBot.id, { apiKey: 'a-key-of-a-taken-account' })).status,
      ).toBe(201);
      const taken = await replace(user, connection.id, { apiKey: 'a-key-of-a-taken-account' });

      expect(free.status).toBe(422);
      expect(taken.status).toBe(422);
      expect(taken.body).toEqual(free.body);
      expect(JSON.stringify(taken.body)).not.toMatch(/taken|already|connected/i);
      await expectOldKeyKept(connection.id);
    });

    it('never moves a key onto the sub-account another bot already runs on', async () => {
      const { admin, user, connection } = await setupBotWithKey();
      const second = await createActiveBot(admin);
      const other = await startBot(user, second.id, { apiKey: 'second-account-key' });
      expect(other.status).toBe(201);

      const res = await replace(user, connection.id, { apiKey: 'second-account-key-rotated' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_MISMATCH');
      await expectOldKeyKept(connection.id);
      expect(await ConnectionModel.countDocuments()).toBe(2);
    });
  });

  describe('a key the site must not keep', () => {
    it('refuses a key that can withdraw even when it is the very same sub-account', async () => {
      const { user, userId, connection } = await setupBotWithKey();

      const res = await replace(user, connection.id, {
        apiKey: 'a-valid-looking-key-withdraw-rotated',
      });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
      await expectOldKeyKept(connection.id);
      await waitForAuditEntry({
        action: 'connection.key_replace',
        outcome: 'failure',
        actorUserId: userId,
        targetId: connection.id,
        'metadata.reason': 'withdrawal_permission',
      });
    });

    it('refuses a key with withdrawal permission, keeps the old one, and records it', async () => {
      const { user, userId, connection } = await setupBotWithKey();

      const res = await replace(user, connection.id, { apiKey: 'withdraw-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
      await expectOldKeyKept(connection.id);
      await waitForAuditEntry({
        action: 'connection.key_replace',
        outcome: 'failure',
        actorUserId: userId,
        'metadata.reason': 'withdrawal_permission',
      });
    });

    it.each([
      ['silent-withdraw-key', 422, 'WITHDRAWAL_PERMISSION_DETECTED'],
      ['no-trade-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['throws-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['missing-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['long-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['number-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['unreachable-key', 503, 'SERVICE_UNAVAILABLE'],
    ])('%s: %i %s, and the old key stays', async (apiKey, status, code) => {
      const { user, connection } = await setupBotWithKey();

      const res = await replace(user, connection.id, { apiKey });

      expect(res.status).toBe(status);
      expect(res.body.error.code).toBe(code);
      expect(JSON.stringify(res.body)).not.toContain('raw internal detail');
      await expectOldKeyKept(connection.id);
    });

    it('answers 503 when no adapter is registered for the exchange yet', async () => {
      const { user, connection } = await setupBotWithKey();

      const res = await replace(user, connection.id, {}, appWithNoAdapters);

      expect(res.status).toBe(503);
      await expectOldKeyKept(connection.id);
    });
  });

  describe('a request that cannot succeed never reaches the exchange', () => {
    const expectNoExchangeCall = async (send: () => Promise<request.Response>) => {
      const before = exchangeCalls;
      const res = await send();
      expect(exchangeCalls).toBe(before);
      return res;
    };

    it("404s for another user's bot, and does not send them the key", async () => {
      const { connection } = await setupBotWithKey();
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

      const res = await expectNoExchangeCall(() => replace(bob, connection.id));

      expect(res.status).toBe(404);
      await expectOldKeyKept(connection.id);
    });

    it.each(['not-an-id', '507f1f77bcf86cd799439011'])('404s for the id %s', async (id) => {
      const { user } = await setupBotWithKey();

      const res = await expectNoExchangeCall(() => replace(user, id));

      expect(res.status).toBe(404);
    });

    it.each([
      ['no key', { apiKey: undefined }],
      ['no secret', { apiSecret: undefined }],
      ['a key that is too short', { apiKey: 'short' }],
      ['a secret that is only blanks', { apiSecret: '            ' }],
      ['a key that is too long', { apiKey: 'k'.repeat(257) }],
      ['a key that is not a string', { apiKey: 12345678901 }],
      ['another exchange', { exchange: 'bybit' }],
      ['another sub-account id', { exchangeUid: 'uid-of-something-else' }],
      ['another label', { label: 'Renamed' }],
      ['a usable flag', { isUsable: true }],
      ['another bot', { botId: '507f1f77bcf86cd799439011' }],
      ['permissions', { permissions: { canWithdraw: false } }],
    ])('400s for %s', async (_name, overrides) => {
      const { user, connection } = await setupBotWithKey();

      const res = await expectNoExchangeCall(() => replace(user, connection.id, overrides));

      expect(res.status).toBe(400);
      await expectOldKeyKept(connection.id);
    });

    it('415s for a body that is not JSON', async () => {
      const { user, connection } = await setupBotWithKey();

      const res = await expectNoExchangeCall(() =>
        request(app)
          .put(`/api/connections/${connection.id}/account/key`)
          .set('Cookie', user)
          .set('Content-Type', 'text/plain')
          .send('apiKey=a-valid-looking-key-rotated'),
      );

      expect(res.status).toBe(415);
      await expectOldKeyKept(connection.id);
    });

    describe('a signal being executed right now goes first', () => {
      const lockUntil = (id: string, value: Date | null) =>
        ConnectionModel.updateOne({ _id: id }, { $set: { signalLockUntil: value } });

      it('waits: 409 SIGNAL_IN_PROGRESS, the key never leaves, the old key stays and it is recorded', async () => {
        const { user, userId, connection } = await setupBotWithKey();
        await lockUntil(connection.id, new Date(Date.now() + 60_000));

        const res = await expectNoExchangeCall(() => replace(user, connection.id));

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('SIGNAL_IN_PROGRESS');
        await expectOldKeyKept(connection.id);
        await waitForAuditEntry({
          action: 'connection.key_replace',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'signal_in_progress',
        });
      });

      it.each([
        ['has expired', () => new Date(Date.now() - 60_000)],
        ['was cleared', () => null],
      ])('does not wait for a lock that %s', async (_name, value) => {
        const { user, connection } = await setupBotWithKey();
        await lockUntil(connection.id, value());

        const res = await replace(user, connection.id);

        expect(res.status).toBe(200);
      });

      it('writes nothing when the worker took the bot while the exchange was being asked', async () => {
        const { user, userId, connection } = await setupBotWithKey();
        vi.spyOn(fakeBinanceAdapter, 'verifyApiKey').mockImplementationOnce(async () => {
          await lockUntil(connection.id, new Date(Date.now() + 60_000));
          return { accountId: 'uid-of-a-valid-looking-key', canTrade: true, canWithdraw: false };
        });

        const res = await replace(user, connection.id);

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('SIGNAL_IN_PROGRESS');
        await expectOldKeyKept(connection.id);
        await waitForAuditEntry({
          action: 'connection.key_replace',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'signal_in_progress',
        });
      });
    });
  });

  it('404s, and stores nothing, when the bot was deleted while the exchange was being asked', async () => {
    const { user, connection } = await setupBotWithKey();
    vi.spyOn(fakeBinanceAdapter, 'verifyApiKey').mockImplementationOnce(async () => {
      await ConnectionModel.deleteOne({ _id: connection.id });
      return { accountId: 'uid-of-a-valid-looking-key', canTrade: true, canWithdraw: false };
    });

    const res = await replace(user, connection.id);

    expect(res.status).toBe(404);
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('does not write a key onto an account the bot was moved to meanwhile - even one with the same id on another exchange', async () => {
    const { user, connection } = await setupBotWithKey();
    vi.spyOn(fakeBinanceAdapter, 'verifyApiKey').mockImplementationOnce(async () => {
      // The bot is moved to Bybit, to an account whose id is the very string Binance reports.
      await ConnectionModel.updateOne(
        { _id: connection.id },
        { $set: { 'account.exchange': 'bybit' } },
      );
      return { accountId: 'uid-of-a-valid-looking-key', canTrade: true, canWithdraw: false };
    });

    const res = await replace(user, connection.id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED_CONCURRENTLY');
    const { stored, apiKey } = await storedKeys(connection.id);
    expect(stored.account.exchange).toBe('bybit');
    expect(apiKey).toBe('a-valid-looking-key');
  });

  it('writes the key and the secret in ONE update, that names the sub-account and touches nothing of the bot', async () => {
    const { user, connection } = await setupBotWithKey();
    const one = vi.spyOn(ConnectionModel, 'findOneAndUpdate');
    const updateOne = vi.spyOn(ConnectionModel, 'updateOne');
    const updateMany = vi.spyOn(ConnectionModel, 'updateMany');

    const res = await replace(user, connection.id);

    expect(res.status).toBe(200);
    expect(one).toHaveBeenCalledTimes(1);
    expect(updateOne).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
    const [filter, change] = one.mock.calls[0] as unknown as [
      Record<string, unknown>,
      Record<string, Record<string, unknown>>,
    ];
    // The account's own id is in the filter: the key can only land on the account it was verified for.
    expect(filter).toMatchObject({ 'account.exchangeUid': 'uid-of-a-valid-looking-key' });
    expect(Object.keys(change)).toEqual(['$set']);
    const written = Object.keys(change['$set']!);
    expect(written).toEqual(
      expect.arrayContaining(['account.apiKeyEncrypted', 'account.apiSecretEncrypted']),
    );
    // Nothing outside the sub-account: not the status, not the pause reason.
    expect(written.every((path) => path.startsWith('account.'))).toBe(true);
    expect(written).not.toContain('account.exchangeUid');
    expect(written).not.toContain('account.label');
  });

  it('records the bot by its canonical id even when the URL spells it differently', async () => {
    const { user, userId, connection } = await setupBotWithKey();

    const res = await replace(user, (connection.id as string).toUpperCase());

    expect(res.status).toBe(200);
    await waitForAuditEntry({
      action: 'connection.key_replace',
      actorUserId: userId,
      targetId: connection.id,
    });
  });

  it('keeps the old key if the write itself fails', async () => {
    const { user, connection } = await setupBotWithKey();
    vi.spyOn(ConnectionModel, 'findOneAndUpdate').mockRejectedValueOnce(new Error('db is down'));

    const res = await replace(user, connection.id);

    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain('db is down');
    await expectOldKeyKept(connection.id);
  });

  it('can be done again - a second replacement is just another key', async () => {
    const { user, connection } = await setupBotWithKey();

    expect((await replace(user, connection.id)).status).toBe(200);
    const again = await replace(user, connection.id, {
      apiKey: 'a-valid-looking-key-rotated-rotated',
      apiSecret: 'a-third-looking-secret',
    });

    expect(again.status).toBe(200);
    const { apiKey, apiSecret } = await storedKeys(connection.id);
    expect(apiKey).toBe('a-valid-looking-key-rotated-rotated');
    expect(apiSecret).toBe('a-third-looking-secret');
  });

  it('shows the same summary afterwards when the bot is read back', async () => {
    const { user, connection } = await setupBotWithKey();
    await replace(user, connection.id);

    const res = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(SECRET_LOOKING);
    expect(res.body.connection.account.isUsable).toBe(true);
  });
});

describe('moving a bot to another sub-account - POST .../account/check and PUT .../account', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const NEW_KEY = 'a-key-of-the-new-account';
  const OLD_UID = 'uid-of-old-account-key';

  const checkBody = (overrides: Record<string, unknown> = {}) => ({
    exchange: 'binance',
    apiKey: NEW_KEY,
    apiSecret: 'a-new-account-secret',
    ...overrides,
  });

  const switchBody = (overrides: Record<string, unknown> = {}) => ({
    exchange: 'binance',
    label: 'New sub-account',
    subAccountRef: 'new-sub',
    apiKey: NEW_KEY,
    apiSecret: 'a-new-account-secret',
    ...overrides,
  });

  const check = (
    cookie: string,
    id: string,
    overrides: Record<string, unknown> = {},
    targetApp: typeof app = app,
  ) =>
    request(targetApp)
      .post(`/api/connections/${id}/account/check`)
      .set('Cookie', cookie)
      .send(checkBody(overrides));

  /** The tag of the account the user is shown right now - what the page hands back with the move. */
  const shownTag = async (
    cookie: string,
    id: string,
    targetApp: typeof app = app,
  ): Promise<string> => {
    const res = await request(targetApp).get(`/api/connections/${id}`).set('Cookie', cookie);
    if (res.status === 200) return res.body.connection.account.token as string;
    // Not the caller's bot, a malformed id, an unverified email: the move is refused for that
    // before the tag is looked at, so any well-formed tag will do. Anything else is a broken setup.
    if (![403, 404].includes(res.status)) throw new Error(`could not read the bot: ${res.status}`);
    return 'f'.repeat(32);
  };

  const switchTo = async (
    cookie: string,
    id: string,
    overrides: Record<string, unknown> = {},
    targetApp: typeof app = app,
  ) =>
    request(targetApp)
      .put(`/api/connections/${id}/account`)
      .set('Cookie', cookie)
      .send(switchBody({ expectedAccount: await shownTag(cookie, id, targetApp), ...overrides }));

  /** A user's running bot, on a sub-account whose key is `old-account-key`. */
  const setupBotOnOldAccount = async (botOverrides: Record<string, unknown> = {}) => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user, userId } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin, botOverrides);
    const created = await startBot(user, bot.id, {
      apiKey: 'old-account-key',
      label: 'Old sub-account',
      subAccountRef: 'old-sub',
    });
    expect(created.status).toBe(201);
    return { admin, user, userId, bot, connection: created.body.connection };
  };

  const storedAccount = async (id: string) => {
    const stored = await ConnectionModel.findById(id).select(
      '+account.apiKeyEncrypted +account.apiSecretEncrypted',
    );
    const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
    return {
      stored: stored!,
      account: stored!.toObject().account,
      apiKey: decryptSecret(
        encryptionKey,
        stored!.account.apiKeyEncrypted as EncryptedSecret,
        `connection:${id}:account.apiKeyEncrypted`,
      ),
      apiSecret: decryptSecret(
        encryptionKey,
        stored!.account.apiSecretEncrypted as EncryptedSecret,
        `connection:${id}:account.apiSecretEncrypted`,
      ),
    };
  };

  const expectStillOnOldAccount = async (id: string) => {
    const { account, apiKey, apiSecret } = await storedAccount(id);
    expect(account).toMatchObject({
      exchange: 'binance',
      network: 'testnet',
      label: 'Old sub-account',
      subAccountRef: 'old-sub',
      exchangeUid: OLD_UID,
    });
    expect(apiKey).toBe('old-account-key');
    expect(apiSecret).toBe('a-valid-looking-secret');
  };

  const expectNoExchangeCall = async (send: () => Promise<request.Response>) => {
    const before = exchangeCalls;
    const res = await send();
    expect(exchangeCalls).toBe(before);
    return res;
  };

  describe('POST /:id/account/check - asking, without saving anything', () => {
    it('requires a signed-in user', async () => {
      const { connection } = await setupBotOnOldAccount();

      const res = await request(app)
        .post(`/api/connections/${connection.id}/account/check`)
        .send(checkBody());

      expect(res.status).toBe(401);
    });

    it('refuses a signed-in user whose email is not verified, and does not ask the exchange', async () => {
      const { connection } = await setupBotOnOldAccount();
      const registered = await request(app).post('/api/auth/register').send({
        email: 'unverified@example.com',
        password: PASSWORD,
        displayName: 'Shalom',
        legal: ACCEPTED_LEGAL,
      });

      const res = await expectNoExchangeCall(() => check(cookieHeader(registered), connection.id));

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    });

    it('says a free, trade-only key is fine - and writes nothing, not even a timestamp', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      const raw = (id: string) =>
        ConnectionModel.collection.findOne({ _id: new Types.ObjectId(id) });
      const before = await raw(connection.id);

      const calls = exchangeCalls;
      const res = await check(user, connection.id);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ verified: true });
      expect(exchangeCalls).toBe(calls + 1);
      expect(await raw(connection.id)).toEqual(before);
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });

    it('is not held up by a signal in progress - only the move itself waits for that', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        { $set: { signalLockUntil: new Date(Date.now() + 60_000) } },
      );

      expect((await check(user, connection.id)).status).toBe(200);
    });

    it('refuses the key of the account the bot already runs on, and points to replacing a key', async () => {
      const { user, userId, connection } = await setupBotOnOldAccount();

      const res = await check(user, connection.id, { apiKey: 'old-account-key-rotated' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('SAME_EXCHANGE_ACCOUNT');
      await waitForAuditEntry({
        action: 'connection.account_check',
        outcome: 'failure',
        actorUserId: userId,
        targetId: connection.id,
        'metadata.reason': 'same_sub_account',
      });
    });

    it('refuses a sub-account another user runs a bot on, and one of the user’s own, in the same words', async () => {
      const { admin, user, connection } = await setupBotOnOldAccount();
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const bobsBot = await createActiveBot(admin);
      expect((await startBot(bob, bobsBot.id, { apiKey: 'bobs-account-key' })).status).toBe(201);
      const second = await createActiveBot(admin);
      expect((await startBot(user, second.id, { apiKey: 'second-account-key' })).status).toBe(201);

      const bobs = await check(user, connection.id, { apiKey: 'bobs-account-key' });
      const own = await check(user, connection.id, { apiKey: 'second-account-key' });

      expect(bobs.status).toBe(409);
      expect(bobs.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
      expect(own.status).toBe(409);
      expect(own.body).toEqual(bobs.body);
    });

    it('refuses a key that can withdraw, and records it', async () => {
      const { user, userId, connection } = await setupBotOnOldAccount();

      const res = await check(user, connection.id, { apiKey: 'withdraw-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
      await waitForAuditEntry({
        action: 'connection.account_check',
        outcome: 'failure',
        actorUserId: userId,
        'metadata.reason': 'withdrawal_permission',
      });
    });

    it.each([
      ['silent-withdraw-key', 422, 'WITHDRAWAL_PERMISSION_DETECTED'],
      ['no-trade-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['throws-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['missing-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['long-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['number-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
      ['unreachable-key', 503, 'SERVICE_UNAVAILABLE'],
    ])('%s: %i %s', async (apiKey, status, code) => {
      const { user, connection } = await setupBotOnOldAccount();

      const res = await check(user, connection.id, { apiKey });

      expect(res.status).toBe(status);
      expect(res.body.error.code).toBe(code);
      expect(JSON.stringify(res.body)).not.toContain('raw internal detail');
    });

    it('answers 503 when no adapter is registered for the exchange yet', async () => {
      const { user, connection } = await setupBotOnOldAccount();

      const res = await check(user, connection.id, {}, appWithNoAdapters);

      expect(res.status).toBe(503);
    });

    it('refuses an exchange the strategy does not support, before asking it anything', async () => {
      const { user, connection } = await setupBotOnOldAccount();

      const res = await expectNoExchangeCall(() =>
        check(user, connection.id, { exchange: 'bybit' }, appWithTwoExchanges),
      );

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_NOT_SUPPORTED_BY_BOT');
    });

    it("404s for another user's bot, and does not send them the key", async () => {
      const { connection } = await setupBotOnOldAccount();
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

      const res = await expectNoExchangeCall(() => check(bob, connection.id));

      expect(res.status).toBe(404);
    });

    it.each([
      ['no exchange', { exchange: undefined }],
      ['an exchange we do not know', { exchange: 'kraken' }],
      ['no key', { apiKey: undefined }],
      ['a key that is too short', { apiKey: 'short' }],
      ['a secret that is only blanks', { apiSecret: '            ' }],
      ['a label', { label: 'Not needed here' }],
      ['a sub-account reference', { subAccountRef: 'not-needed-here' }],
      ['an account id', { exchangeUid: 'uid-of-something-else' }],
      ['another bot', { botId: '507f1f77bcf86cd799439011' }],
    ])('400s for %s, before asking the exchange', async (_name, overrides) => {
      const { user, connection } = await setupBotOnOldAccount();

      const res = await expectNoExchangeCall(() => check(user, connection.id, overrides));

      expect(res.status).toBe(400);
    });

    it('415s for a body that is not JSON', async () => {
      const { user, connection } = await setupBotOnOldAccount();

      const res = await expectNoExchangeCall(() =>
        request(app)
          .post(`/api/connections/${connection.id}/account/check`)
          .set('Cookie', user)
          .set('Content-Type', 'text/plain')
          .send('apiKey=a-key-of-the-new-account'),
      );

      expect(res.status).toBe(415);
    });
  });

  describe('PUT /:id/account - moving the bot', () => {
    it('requires a signed-in user', async () => {
      const { connection } = await setupBotOnOldAccount();

      const res = await request(app)
        .put(`/api/connections/${connection.id}/account`)
        .send(switchBody());

      expect(res.status).toBe(401);
      await expectStillOnOldAccount(connection.id);
    });

    it('refuses a signed-in user whose email is not verified, and does not ask the exchange', async () => {
      const { connection } = await setupBotOnOldAccount();
      const registered = await request(app).post('/api/auth/register').send({
        email: 'unverified@example.com',
        password: PASSWORD,
        displayName: 'Shalom',
        legal: ACCEPTED_LEGAL,
      });

      const res = await expectNoExchangeCall(() =>
        switchTo(cookieHeader(registered), connection.id),
      );

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
      await expectStillOnOldAccount(connection.id);
    });

    it('re-points the same bot at the new sub-account - all of it, keys encrypted and bound to the bot - and says nothing of them', async () => {
      const { user, userId, bot, connection } = await setupBotOnOldAccount();

      const res = await switchTo(user, connection.id);

      expect(res.status).toBe(200);
      expect(res.body.connection.id).toBe(connection.id);
      expect(res.body.connection.botId).toBe(bot.id);
      expect(res.body.connection.account).toEqual({
        exchange: 'binance',
        network: 'testnet',
        label: 'New sub-account',
        subAccountRef: 'new-sub',
        isUsable: true,
        // Another account is another tag.
        token: expect.stringMatching(/^[0-9a-f]{32}$/),
      });
      expect(res.body.connection.account.token).not.toBe(connection.account.token);
      expect(JSON.stringify(res.body)).not.toMatch(SECRET_LOOKING);
      expect(JSON.stringify(res.body)).not.toContain(NEW_KEY);
      expect(JSON.stringify(res.body)).not.toContain('a-new-account-secret');

      const { stored, account, apiKey, apiSecret } = await storedAccount(connection.id);
      expect(account).toMatchObject({
        exchange: 'binance',
        label: 'New sub-account',
        subAccountRef: 'new-sub',
        exchangeUid: 'uid-of-a-key-of-the-new-account',
        isUsable: true,
        permissions: { canTrade: true, canWithdraw: false },
      });
      expect(apiKey).toBe(NEW_KEY);
      expect(apiSecret).toBe('a-new-account-secret');
      expect(JSON.stringify(stored.account.apiKeyEncrypted)).not.toContain('new-account');
      // Same bot: same id, same owner, same strategy, same age.
      expect(stored.userId.toString()).toBe(userId);
      expect(stored.botId.toString()).toBe(bot.id);
      expect(stored.createdAt.toISOString()).toBe(connection.createdAt);
      expect(await ConnectionModel.countDocuments()).toBe(1);
    });

    it('records the move without a key in it', async () => {
      const { user, userId, connection } = await setupBotOnOldAccount();

      await switchTo(user, connection.id);

      const entry = await waitForAuditEntry({
        action: 'connection.account_switch',
        outcome: 'success',
        actorUserId: userId,
        targetId: connection.id,
      });
      expect(entry.metadata).toEqual({
        fromExchange: 'binance',
        fromExchangeUid: OLD_UID,
        network: 'testnet',
        toExchange: 'binance',
        toExchangeUid: 'uid-of-a-key-of-the-new-account',
      });
      // The exchange's own ids are in the record; the key and the secret never are.
      expect(JSON.stringify(entry)).not.toMatch(/apiKey|apiSecret|a-new-account-secret|ciphertext/);
    });

    it('trims a key pasted with stray whitespace, so what is verified is what is stored', async () => {
      const { user, connection } = await setupBotOnOldAccount();

      const res = await switchTo(user, connection.id, {
        label: '  New sub-account ',
        apiKey: `  ${NEW_KEY}\n`,
        apiSecret: ' a-new-account-secret ',
      });

      expect(res.status).toBe(200);
      const { account, apiKey, apiSecret } = await storedAccount(connection.id);
      expect(account.label).toBe('New sub-account');
      expect(apiKey).toBe(NEW_KEY);
      expect(apiSecret).toBe('a-new-account-secret');
    });

    it.each(['active', 'paused', 'disabled'] as const)(
      'leaves a %s bot exactly as it was - only its owner turns it on or off',
      async (status) => {
        const { user, connection } = await setupBotOnOldAccount();
        await ConnectionModel.updateOne(
          { _id: connection.id },
          {
            $set: {
              status,
              ...(status === 'paused' ? { pauseReason: 'strategy_deactivated' } : {}),
              ...(status === 'disabled' ? { disabledReason: 'bad key' } : {}),
            },
          },
        );

        const res = await switchTo(user, connection.id);

        expect(res.status).toBe(200);
        const after = await ConnectionModel.findById(connection.id);
        expect(after?.status).toBe(status);
        expect(after?.pauseReason).toBe(status === 'paused' ? 'strategy_deactivated' : undefined);
        expect(after?.disabledReason).toBe(status === 'disabled' ? 'bad key' : undefined);
      },
    );

    it('works for a bot whose strategy has since been switched off', async () => {
      const { admin, user, bot, connection } = await setupBotOnOldAccount();
      await request(app)
        .patch(`/api/admin/bots/${bot.id}/status`)
        .set('Cookie', admin)
        .send({ status: 'paused' });

      const res = await switchTo(user, connection.id);

      expect(res.status).toBe(200);
      const after = await ConnectionModel.findById(connection.id);
      expect(after?.status).toBe('paused');
      expect(after?.pauseReason).toBe('strategy_deactivated');
      expect(after?.account.exchangeUid).toBe('uid-of-a-key-of-the-new-account');
    });

    it('leaves nothing of the old account behind - not even the mark of its last error', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        { $set: { 'account.isUsable': false, 'account.lastErrorAt': new Date() } },
      );

      const res = await switchTo(user, connection.id);

      expect(res.status).toBe(200);
      expect(res.body.connection.account.isUsable).toBe(true);
      const { account } = await storedAccount(connection.id);
      expect(account.isUsable).toBe(true);
      expect(account.lastErrorAt).toBeUndefined();
    });

    it('frees the old sub-account for anyone, and the new one is taken from then on', async () => {
      const { admin, user, connection } = await setupBotOnOldAccount();
      expect((await switchTo(user, connection.id)).status).toBe(200);
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const bobsBot = await createActiveBot(admin);

      const onOld = await startBot(bob, bobsBot.id, { apiKey: 'old-account-key' });
      const onNew = await startBot(bob, (await createActiveBot(admin)).id, { apiKey: NEW_KEY });

      expect(onOld.status).toBe(201);
      expect(onNew.status).toBe(409);
      expect(onNew.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
    });

    it('can be done again, and again - every account it leaves is free', async () => {
      const { user, connection } = await setupBotOnOldAccount();

      expect((await switchTo(user, connection.id)).status).toBe(200);
      const second = await switchTo(user, connection.id, {
        apiKey: 'a-key-of-a-third-account',
        label: 'Third sub-account',
      });
      const back = await switchTo(user, connection.id, {
        apiKey: 'old-account-key',
        apiSecret: 'a-valid-looking-secret',
        label: 'Old sub-account',
        subAccountRef: 'old-sub',
      });

      expect(second.status).toBe(200);
      expect(back.status).toBe(200);
      await expectStillOnOldAccount(connection.id);
    });

    it('takes the balance read of the old sub-account with it, so the new one is read at once and never shown the old amount', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      await ConnectionModel.updateOne(
        { _id: connection.id },
        {
          $set: {
            'account.balance': { asset: 'USDT', free: '500', readAt: new Date() },
            'account.balanceDueAt': new Date(Date.now() + 86_400_000),
            'account.balanceClaimedAt': new Date(),
            'account.balanceFailedAt': new Date(),
          },
        },
      );

      const res = await switchTo(user, connection.id);

      expect(res.status).toBe(200);
      const { account } = await storedAccount(connection.id);
      expect(account.balance).toBeUndefined();
      expect(account.balanceDueAt).toBeUndefined();
      expect(account.balanceClaimedAt).toBeUndefined();
      expect(account.balanceFailedAt).toBeUndefined();
    });

    describe('to another exchange', () => {
      it('moves the bot, when the strategy supports that exchange', async () => {
        const { user, userId, connection } = await setupBotOnOldAccount({
          supportedExchanges: ['binance', 'bybit'],
        });

        const res = await switchTo(user, connection.id, { exchange: 'bybit' }, appWithTwoExchanges);

        expect(res.status).toBe(200);
        expect(res.body.connection.account.exchange).toBe('bybit');
        const { account } = await storedAccount(connection.id);
        expect(account).toMatchObject({
          exchange: 'bybit',
          exchangeUid: 'uid-of-a-key-of-the-new-account',
        });
        await waitForAuditEntry({
          action: 'connection.account_switch',
          actorUserId: userId,
          'metadata.fromExchange': 'binance',
          'metadata.toExchange': 'bybit',
        });
      });

      it('treats the same account id on another exchange as another account', async () => {
        const { admin, user, connection } = await setupBotOnOldAccount({
          supportedExchanges: ['binance', 'bybit'],
        });
        const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
        const bobsBot = await createActiveBot(admin);
        // Bob's account on Binance has the very id the key names on Bybit.
        expect((await startBot(bob, bobsBot.id, { apiKey: NEW_KEY })).status).toBe(201);

        const res = await switchTo(user, connection.id, { exchange: 'bybit' }, appWithTwoExchanges);

        expect(res.status).toBe(200);
      });

      it('refuses an exchange the strategy does not support, before asking it anything', async () => {
        const { user, connection } = await setupBotOnOldAccount();

        const res = await expectNoExchangeCall(() =>
          switchTo(user, connection.id, { exchange: 'bybit' }, appWithTwoExchanges),
        );

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('EXCHANGE_NOT_SUPPORTED_BY_BOT');
        await expectStillOnOldAccount(connection.id);
      });

      it('answers 503 for an exchange with no adapter yet, and keeps the old account', async () => {
        const { user, connection } = await setupBotOnOldAccount({
          supportedExchanges: ['binance', 'bybit'],
        });

        const res = await switchTo(user, connection.id, { exchange: 'bybit' });

        expect(res.status).toBe(503);
        await expectStillOnOldAccount(connection.id);
      });
    });

    describe('a sub-account the bot must not move to', () => {
      it('refuses the key of the account it is already on - that is replacing a key - even with a new name', async () => {
        const { user, userId, connection } = await setupBotOnOldAccount();

        const res = await switchTo(user, connection.id, {
          apiKey: 'old-account-key-rotated',
          label: 'Renamed',
        });

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('SAME_EXCHANGE_ACCOUNT');
        await expectStillOnOldAccount(connection.id);
        await waitForAuditEntry({
          action: 'connection.account_switch',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'same_sub_account',
        });
      });

      it('refuses a sub-account another user runs a bot on, and one of the user’s own, in the same words', async () => {
        const { admin, user, userId, connection } = await setupBotOnOldAccount();
        const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
        expect(
          (await startBot(bob, (await createActiveBot(admin)).id, { apiKey: 'bobs-account-key' }))
            .status,
        ).toBe(201);
        expect(
          (
            await startBot(user, (await createActiveBot(admin)).id, {
              apiKey: 'second-account-key',
            })
          ).status,
        ).toBe(201);

        const bobs = await switchTo(user, connection.id, { apiKey: 'bobs-account-key' });
        const own = await switchTo(user, connection.id, { apiKey: 'second-account-key' });

        expect(bobs.status).toBe(409);
        expect(bobs.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
        expect(own.status).toBe(409);
        expect(own.body).toEqual(bobs.body);
        await expectStillOnOldAccount(connection.id);
        expect(await ConnectionModel.countDocuments()).toBe(3);
        await waitForAuditEntry({
          action: 'connection.account_switch',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'sub_account_already_connected',
        });
      });

      it('lets the unique index decide when the sub-account is taken between the check and the write', async () => {
        const { admin, user, connection } = await setupBotOnOldAccount();
        const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
        expect(
          (await startBot(bob, (await createActiveBot(admin)).id, { apiKey: 'race-account-key' }))
            .status,
        ).toBe(201);
        // The early look finds nothing; only the database's own rule is left to say no.
        vi.spyOn(ConnectionModel, 'exists').mockResolvedValueOnce(null as never);

        const res = await switchTo(user, connection.id, { apiKey: 'race-account-key' });

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
        await expectStillOnOldAccount(connection.id);
        expect(await ConnectionModel.countDocuments()).toBe(2);
      });
    });

    describe('a key the site must not keep', () => {
      it('refuses a key that can withdraw, keeps the old account, and records it', async () => {
        const { user, userId, connection } = await setupBotOnOldAccount();

        const res = await switchTo(user, connection.id, { apiKey: 'withdraw-key' });

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
        await expectStillOnOldAccount(connection.id);
        await waitForAuditEntry({
          action: 'connection.account_switch',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'withdrawal_permission',
        });
      });

      it('refuses a key that can withdraw on another exchange too', async () => {
        const { user, connection } = await setupBotOnOldAccount({
          supportedExchanges: ['binance', 'bybit'],
        });

        const res = await switchTo(
          user,
          connection.id,
          { exchange: 'bybit', apiKey: 'withdraw-key' },
          appWithTwoExchanges,
        );

        expect(res.status).toBe(422);
        expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
        await expectStillOnOldAccount(connection.id);
      });

      it.each([
        ['silent-withdraw-key', 422, 'WITHDRAWAL_PERMISSION_DETECTED'],
        ['no-trade-key', 422, 'EXCHANGE_KEY_REJECTED'],
        ['throws-key', 422, 'EXCHANGE_KEY_REJECTED'],
        ['missing-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
        ['long-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
        ['number-id-key', 422, 'EXCHANGE_KEY_REJECTED'],
        ['unreachable-key', 503, 'SERVICE_UNAVAILABLE'],
      ])('%s: %i %s, and the old account stays', async (apiKey, status, code) => {
        const { user, connection } = await setupBotOnOldAccount();

        const res = await switchTo(user, connection.id, { apiKey });

        expect(res.status).toBe(status);
        expect(res.body.error.code).toBe(code);
        expect(JSON.stringify(res.body)).not.toContain('raw internal detail');
        await expectStillOnOldAccount(connection.id);
      });
    });

    describe('a signal being executed right now goes first', () => {
      const lockUntil = (id: string, value: Date | null) =>
        ConnectionModel.updateOne({ _id: id }, { $set: { signalLockUntil: value } });

      it('waits: 409 SIGNAL_IN_PROGRESS, the old account stays, and it is recorded', async () => {
        const { user, userId, connection } = await setupBotOnOldAccount();
        await lockUntil(connection.id, new Date(Date.now() + 60_000));

        const res = await switchTo(user, connection.id);

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('SIGNAL_IN_PROGRESS');
        await expectStillOnOldAccount(connection.id);
        await waitForAuditEntry({
          action: 'connection.account_switch',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'signal_in_progress',
        });
      });

      it('does not even send the key to the exchange while a signal is in flight', async () => {
        const { user, connection } = await setupBotOnOldAccount();
        await lockUntil(connection.id, new Date(Date.now() + 60_000));

        const res = await expectNoExchangeCall(() => switchTo(user, connection.id));

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('SIGNAL_IN_PROGRESS');
        await expectStillOnOldAccount(connection.id);
      });

      it('goes through once the lock has expired', async () => {
        const { user, connection } = await setupBotOnOldAccount();
        await lockUntil(connection.id, new Date(Date.now() + 60_000));
        expect((await switchTo(user, connection.id)).status).toBe(409);

        await lockUntil(connection.id, new Date(Date.now() - 1_000));
        const res = await switchTo(user, connection.id);

        expect(res.status).toBe(200);
      });

      it.each([
        ['has expired', () => new Date(Date.now() - 60_000)],
        ['was cleared', () => null],
      ])('does not wait for a lock that %s', async (_name, value) => {
        const { user, connection } = await setupBotOnOldAccount();
        await lockUntil(connection.id, value());

        const res = await switchTo(user, connection.id);

        expect(res.status).toBe(200);
      });

      it('never shows a client the lock', async () => {
        const { user, connection } = await setupBotOnOldAccount();
        await lockUntil(connection.id, new Date(Date.now() + 60_000));

        const one = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);
        const all = await request(app).get('/api/connections').set('Cookie', user);

        expect(JSON.stringify(one.body)).not.toContain('signalLockUntil');
        expect(JSON.stringify(all.body)).not.toContain('signalLockUntil');
      });
    });

    describe('the account the user was shown', () => {
      it('is named by an opaque tag - the same on every answer, and not the exchange’s own id', async () => {
        const { user, connection } = await setupBotOnOldAccount();

        const one = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);
        const all = await request(app).get('/api/connections').set('Cookie', user);

        const tag = one.body.connection.account.token as string;
        expect(tag).toMatch(/^[0-9a-f]{32}$/);
        expect(all.body.connections[0].account.token).toBe(tag);
        expect(connection.account.token).toBe(tag);
        expect(JSON.stringify([one.body, all.body])).not.toContain(OLD_UID);
      });

      it('keeps the tag when a key is replaced, and changes it when the bot moves', async () => {
        const { user, connection } = await setupBotOnOldAccount();
        const tag = connection.account.token as string;
        await request(app)
          .put(`/api/connections/${connection.id}/account/key`)
          .set('Cookie', user)
          .send({ apiKey: 'old-account-key-rotated', apiSecret: 'a-rotated-secret' });
        expect(await shownTag(user, connection.id)).toBe(tag);

        const moved = await switchTo(user, connection.id);

        expect(moved.status).toBe(200);
        expect(moved.body.connection.account.token).not.toBe(tag);
      });

      it('refuses a move confirmed on a screen that is out of date - before asking the exchange', async () => {
        const { user, userId, connection } = await setupBotOnOldAccount();
        const stale = connection.account.token as string;
        // Another tab moves the bot on to a middle account; this tab still shows the old one.
        expect(
          (await switchTo(user, connection.id, { apiKey: 'a-key-of-the-middle-account' })).status,
        ).toBe(200);

        const res = await expectNoExchangeCall(() =>
          switchTo(user, connection.id, { expectedAccount: stale }),
        );

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('ACCOUNT_CHANGED_CONCURRENTLY');
        const { account } = await storedAccount(connection.id);
        expect(account.exchangeUid).toBe('uid-of-a-key-of-the-middle-account');
        await waitForAuditEntry({
          action: 'connection.account_switch',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'account_changed_concurrently',
        });
      });

      it('refuses a tag that never belonged to this bot, the same way', async () => {
        const { user, connection } = await setupBotOnOldAccount();

        const res = await expectNoExchangeCall(() =>
          switchTo(user, connection.id, { expectedAccount: 'a'.repeat(32) }),
        );

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('ACCOUNT_CHANGED_CONCURRENTLY');
        await expectStillOnOldAccount(connection.id);
      });
    });

    describe('when things change while the exchange is being asked', () => {
      it('404s, and stores nothing, when the bot was deleted', async () => {
        const { user, connection } = await setupBotOnOldAccount();
        vi.spyOn(fakeBinanceAdapter, 'verifyApiKey').mockImplementationOnce(async () => {
          await ConnectionModel.deleteOne({ _id: connection.id });
          return {
            accountId: 'uid-of-a-key-of-the-new-account',
            canTrade: true,
            canWithdraw: false,
          };
        });

        const res = await switchTo(user, connection.id);

        expect(res.status).toBe(404);
        expect(await ConnectionModel.countDocuments()).toBe(0);
      });

      it('does not overwrite an account that was moved meanwhile - 409 ACCOUNT_CHANGED_CONCURRENTLY', async () => {
        const { user, userId, connection } = await setupBotOnOldAccount();
        vi.spyOn(fakeBinanceAdapter, 'verifyApiKey').mockImplementationOnce(async () => {
          await ConnectionModel.updateOne(
            { _id: connection.id },
            { $set: { 'account.exchangeUid': 'uid-moved-elsewhere' } },
          );
          return {
            accountId: 'uid-of-a-key-of-the-new-account',
            canTrade: true,
            canWithdraw: false,
          };
        });

        const res = await switchTo(user, connection.id);

        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('ACCOUNT_CHANGED_CONCURRENTLY');
        const { account } = await storedAccount(connection.id);
        expect(account.exchangeUid).toBe('uid-moved-elsewhere');
        expect(account.label).toBe('Old sub-account');
        await waitForAuditEntry({
          action: 'connection.account_switch',
          outcome: 'failure',
          actorUserId: userId,
          'metadata.reason': 'account_changed_concurrently',
        });
      });
    });

    it('writes the whole account in ONE update, that only lands on the account the user was shown', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      const one = vi.spyOn(ConnectionModel, 'findOneAndUpdate');
      const updateOne = vi.spyOn(ConnectionModel, 'updateOne');
      const updateMany = vi.spyOn(ConnectionModel, 'updateMany');
      const deleteOne = vi.spyOn(ConnectionModel, 'deleteOne');

      const res = await switchTo(user, connection.id);

      expect(res.status).toBe(200);
      expect(one).toHaveBeenCalledTimes(1);
      expect(updateOne).not.toHaveBeenCalled();
      expect(updateMany).not.toHaveBeenCalled();
      expect(deleteOne).not.toHaveBeenCalled();
      const [filter, change] = one.mock.calls[0] as unknown as [
        Record<string, unknown>,
        Record<string, Record<string, Record<string, unknown>>>,
      ];
      expect(filter).toMatchObject({
        'account.exchange': 'binance',
        'account.network': 'testnet',
        'account.exchangeUid': OLD_UID,
        signalLockUntil: { $not: { $gt: expect.any(Date) } },
      });
      // Nothing outside the account: not the status, not the pause reason, not the lock.
      expect(Object.keys(change)).toEqual(['$set']);
      expect(Object.keys(change['$set']!)).toEqual(['account']);
      const written = change['$set']!['account']!;
      expect(Object.keys(written).sort()).toEqual([
        'apiKeyEncrypted',
        'apiSecretEncrypted',
        'exchange',
        'exchangeUid',
        'isUsable',
        'label',
        'lastVerifiedAt',
        'network',
        'permissions',
        'subAccountRef',
      ]);
      expect(written['permissions']).toMatchObject({ canTrade: true, canWithdraw: false });
    });

    it('keeps the old account if the write itself fails', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      vi.spyOn(ConnectionModel, 'findOneAndUpdate').mockRejectedValueOnce(new Error('db is down'));

      const res = await switchTo(user, connection.id);

      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('db is down');
      await expectStillOnOldAccount(connection.id);
    });

    it('records the bot by its canonical id even when the URL spells it differently', async () => {
      const { user, userId, connection } = await setupBotOnOldAccount();

      const res = await switchTo(user, (connection.id as string).toUpperCase());

      expect(res.status).toBe(200);
      await waitForAuditEntry({
        action: 'connection.account_switch',
        actorUserId: userId,
        targetId: connection.id,
      });
    });

    it('shows the new account when the bot is read back, and in the list', async () => {
      const { user, connection } = await setupBotOnOldAccount();
      await switchTo(user, connection.id);

      const one = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);
      const all = await request(app).get('/api/connections').set('Cookie', user);

      expect(one.body.connection.account.label).toBe('New sub-account');
      expect(all.body.connections).toHaveLength(1);
      expect(all.body.connections[0].account.label).toBe('New sub-account');
      expect(JSON.stringify([one.body, all.body])).not.toMatch(SECRET_LOOKING);
    });

    describe('a request that cannot succeed never reaches the exchange', () => {
      it("404s for another user's bot", async () => {
        const { connection } = await setupBotOnOldAccount();
        const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

        const res = await expectNoExchangeCall(() => switchTo(bob, connection.id));

        expect(res.status).toBe(404);
        await expectStillOnOldAccount(connection.id);
      });

      it.each(['not-an-id', '507f1f77bcf86cd799439011'])('404s for the id %s', async (id) => {
        const { user } = await setupBotOnOldAccount();

        const res = await expectNoExchangeCall(() => switchTo(user, id));

        expect(res.status).toBe(404);
      });

      it.each([
        ['no exchange', { exchange: undefined }],
        ['an exchange we do not know', { exchange: 'kraken' }],
        ['no name', { label: undefined }],
        ['a name that is only blanks', { label: '    ' }],
        ['a name that is too long', { label: 'x'.repeat(81) }],
        ['no sub-account reference', { subAccountRef: undefined }],
        ['a sub-account reference that is too long', { subAccountRef: 'x'.repeat(201) }],
        ['no key', { apiKey: undefined }],
        ['no secret', { apiSecret: undefined }],
        ['a key that is too short', { apiKey: 'short' }],
        ['a key that is too long', { apiKey: 'k'.repeat(257) }],
        ['a key that is not a string', { apiKey: 12345678901 }],
        ['an account id', { exchangeUid: 'uid-of-something-else' }],
        ['another bot', { botId: '507f1f77bcf86cd799439011' }],
        ['a status', { status: 'active' }],
        ['a usable flag', { isUsable: true }],
        ['permissions', { permissions: { canWithdraw: false } }],
        ['a lock', { signalLockUntil: '2020-01-01T00:00:00Z' }],
        ['no account tag', { expectedAccount: undefined }],
        ['an account tag that is not one', { expectedAccount: 'not-a-tag' }],
        ['an upper-case account tag', { expectedAccount: 'A'.repeat(32) }],
      ])('400s for %s', async (_name, overrides) => {
        const { user, connection } = await setupBotOnOldAccount();

        const res = await expectNoExchangeCall(() => switchTo(user, connection.id, overrides));

        expect(res.status).toBe(400);
        await expectStillOnOldAccount(connection.id);
      });

      it('415s for a body that is not JSON', async () => {
        const { user, connection } = await setupBotOnOldAccount();

        const res = await expectNoExchangeCall(() =>
          request(app)
            .put(`/api/connections/${connection.id}/account`)
            .set('Cookie', user)
            .set('Content-Type', 'text/plain')
            .send('apiKey=a-key-of-the-new-account'),
        );

        expect(res.status).toBe(415);
        await expectStillOnOldAccount(connection.id);
      });
    });
  });
});

describe('PATCH /api/connections/:id/status', () => {
  it('lets the user toggle between active and paused', async () => {
    const { user, connection } = await setupRunningBot();

    const paused = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'paused' });
    expect(paused.status).toBe(200);
    expect(paused.body.connection.status).toBe('paused');

    const reactivated = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'active' });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.connection.status).toBe('active');
  });

  it('rejects "disabled" as a value the user may request', async () => {
    const { user, connection } = await setupRunningBot();

    const res = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'disabled' });

    expect(res.status).toBe(400);
  });

  it('never lets the user move a disabled connection back on their own', async () => {
    const { user, connection } = await setupRunningBot();
    await ConnectionModel.updateOne({ _id: connection.id }, { $set: { status: 'disabled' } });

    const res = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'active' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });
});

describe('DELETE /api/connections/:id', () => {
  it('deletes the bot with its sub-account and keys, and frees the sub-account', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const firstBot = await createActiveBot(admin);
    const secondBot = await createActiveBot(admin);
    const connection = (await startBot(user, firstBot.id, { apiKey: 'shared-key' })).body
      .connection;

    const res = await request(app).delete(`/api/connections/${connection.id}`).set('Cookie', user);

    expect(res.status).toBe(204);
    // Nothing of it is left anywhere: no document, so no keys.
    expect(await ConnectionModel.countDocuments()).toBe(0);
    // The same sub-account can run another strategy now.
    expect((await startBot(user, secondBot.id, { apiKey: 'shared-key' })).status).toBe(201);
  });

  it("404s deleting another user's connection", async () => {
    const { connection } = await setupRunningBot();
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

    const res = await request(app).delete(`/api/connections/${connection.id}`).set('Cookie', bob);

    expect(res.status).toBe(404);
    expect(await ConnectionModel.findById(connection.id)).not.toBeNull();
  });
});

describe('the risk disclosure when a bot is started', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const consents = () => ConsentModel.find({ document: 'risk' }).lean();

  it.each([
    ['is left out', { riskAccepted: undefined }],
    ['is not a date', { riskAccepted: 'latest' }],
    ['is empty', { riskAccepted: '' }],
    ['is a boolean', { riskAccepted: true }],
  ])('refuses a start whose acceptance %s - and never asks the exchange', async (_n, overrides) => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const before = exchangeCalls;

    const res = await startBot(user, bot.id, overrides);

    expect(res.status).toBe(400);
    expect(exchangeCalls).toBe(before);
    expect(await ConnectionModel.countDocuments()).toBe(0);
    expect(await consents()).toHaveLength(0);
  });

  it('answers 409 when the text on the page was not the one in force - before the key leaves for the exchange', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const before = exchangeCalls;

    const res = await startBot(user, bot.id, { riskAccepted: '2020-01-01' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LEGAL_VERSION_OUTDATED');
    expect(exchangeCalls).toBe(before);
    expect(await ConnectionModel.countDocuments()).toBe(0);
    expect(await consents()).toHaveLength(0);
  });

  it('records the acceptance under the id of the bot it started, with who, when and from where', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user, userId } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);

    const res = await startBot(user, bot.id);

    expect(res.status).toBe(201);
    const rows = await consents();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: new Types.ObjectId(userId),
      document: 'risk',
      version: CURRENT_LEGAL_VERSIONS.risk,
      via: 'bot_start',
      connectionId: new Types.ObjectId(res.body.connection.id as string),
      strategyId: new Types.ObjectId(bot.id),
      exchange: 'binance',
    });
    expect(rows[0]?.ip).toBeTruthy();
    expect(rows[0]?.createdAt).toBeInstanceOf(Date);
  });

  it('starts nothing when the proof cannot be written', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    vi.spyOn(ConsentModel, 'create').mockRejectedValueOnce(new Error('disk is full') as never);

    const res = await startBot(user, bot.id);

    expect(res.status).toBe(500);
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('records nothing for a key the exchange refuses - the person never got as far as a bot', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);

    const res = await startBot(user, bot.id, { apiKey: 'withdraw-key' });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await ConnectionModel.countDocuments()).toBe(0);
    expect(await consents()).toHaveLength(0);
  });

  it('keeps the proof when the bot is deleted', async () => {
    const { user, connection } = await setupRunningBot();

    const res = await request(app).delete(`/api/connections/${connection.id}`).set('Cookie', user);

    expect(res.status).toBe(204);
    const rows = await consents();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.connectionId?.toString()).toBe(connection.id);
  });

  it('asks for nothing more when the bot is paused, resumed, or moved to another account', async () => {
    const { user, connection } = await setupRunningBot();

    const paused = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'paused' });
    const resumed = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'active' });
    const moved = await request(app)
      .put(`/api/connections/${connection.id}/account`)
      .set('Cookie', user)
      .send({
        exchange: 'binance',
        label: 'Another sub-account',
        subAccountRef: 'sub-other',
        apiKey: 'another-valid-key',
        apiSecret: 'a-valid-looking-secret',
        expectedAccount: connection.account.token,
      });

    expect([paused.status, resumed.status, moved.status]).toEqual([200, 200, 200]);
    expect(await consents()).toHaveLength(1);
  });

  it('is one proof per bot: two bots, two rows', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const first = await createActiveBot(admin);
    const second = await createActiveBot(admin);

    await startBot(user, first.id);
    await startBot(user, second.id);

    expect(await consents()).toHaveLength(2);
  });
});

describe('an account that has not accepted the documents in force', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** A user with a running bot, then a text moves on: the account has to accept again. */
  const setupUnaccepted = async () => {
    const running = await setupRunningBot();
    await UserModel.updateOne(
      { _id: running.userId },
      { $unset: { termsVersion: 1, privacyVersion: 1 } },
    );
    return running;
  };

  const status = (cookie: string, id: string, next: 'active' | 'paused') =>
    request(app)
      .patch(`/api/connections/${id}/status`)
      .set('Cookie', cookie)
      .send({ status: next });

  it('can still see its bots, pause and delete - whoever declines new terms can stop what runs', async () => {
    const { user, connection } = await setupUnaccepted();

    const list = await request(app).get('/api/connections').set('Cookie', user);
    const one = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);
    const paused = await status(user, connection.id, 'paused');
    const deleted = await request(app)
      .delete(`/api/connections/${connection.id}`)
      .set('Cookie', user);

    expect([list.status, one.status, paused.status, deleted.status]).toEqual([200, 200, 200, 204]);
    expect(await ConnectionModel.countDocuments()).toBe(0);
  });

  it('cannot turn a bot on again, and the exchange is not asked', async () => {
    const { user, connection } = await setupUnaccepted();
    expect((await status(user, connection.id, 'paused')).status).toBe(200);

    const res = await status(user, connection.id, 'active');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
    expect((await ConnectionModel.findById(connection.id))?.status).toBe('paused');
  });

  it('cannot start a bot, check a key, replace it, or move the bot to another account - and the exchange is never asked', async () => {
    const { admin, user, connection } = await setupUnaccepted();
    const another = await createActiveBot(admin, { key: 'another-strategy' });
    const before = exchangeCalls;

    const responses = await Promise.all([
      startBot(user, another.id),
      request(app)
        .put(`/api/connections/${connection.id}/account/key`)
        .set('Cookie', user)
        .send({ apiKey: 'a-valid-looking-key-2', apiSecret: 'a-valid-looking-secret' }),
      request(app)
        .post(`/api/connections/${connection.id}/account/check`)
        .set('Cookie', user)
        .send({
          exchange: 'binance',
          apiKey: 'a-valid-looking-key-3',
          apiSecret: 'a-valid-looking-secret',
        }),
      request(app).put(`/api/connections/${connection.id}/account`).set('Cookie', user).send({
        exchange: 'binance',
        label: 'Moved',
        subAccountRef: 'sub-moved',
        apiKey: 'a-valid-looking-key-4',
        apiSecret: 'a-valid-looking-secret',
        expectedAccount: connection.account.token,
      }),
    ]);

    expect(responses.map((r) => [r.status, r.body.error?.code])).toEqual(
      Array(4).fill([403, 'LEGAL_CONSENT_REQUIRED']),
    );
    expect(exchangeCalls).toBe(before);
    expect(await ConnectionModel.countDocuments()).toBe(1);
  });

  it('is told the documents are the problem even for a body that is wrong in other ways', async () => {
    const { user } = await setupUnaccepted();

    const res = await request(app)
      .post('/api/connections')
      .set('Cookie', user)
      .send({ botId: 'x' });

    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('opens again the moment the documents are accepted', async () => {
    const { admin, user } = await setupUnaccepted();
    const another = await createActiveBot(admin, { key: 'another-strategy' });
    await request(app).post('/api/legal/accept').set('Cookie', user).send(ACCEPTED_LEGAL);

    const res = await startBot(user, another.id);

    expect(res.status).toBe(201);
  });
});

describe('a start that cannot succeed leaves no proof of the risk disclosure', () => {
  it('refuses a sub-account that is already connected before anything is recorded', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const bot = await createActiveBot(admin);
    expect((await startBot(alice, bot.id, { apiKey: 'shared-key' })).status).toBe(201);
    const rowsBefore = await ConsentModel.countDocuments({ document: 'risk' });

    const res = await startBot(bob, bot.id, { apiKey: 'shared-key' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
    expect(await ConsentModel.countDocuments({ document: 'risk' })).toBe(rowsBefore);
  });

  it('answers a double submit by the same person the same way, with no second proof', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    expect((await startBot(user, bot.id, { apiKey: 'shared-key' })).status).toBe(201);

    const again = await startBot(user, bot.id, { apiKey: 'shared-key' });

    expect(again.status).toBe(409);
    expect(await ConsentModel.countDocuments({ document: 'risk' })).toBe(1);
  });
});

describe('turning a bot on and off', () => {
  // A failed assertion must not leave a spy behind for the tests after it.
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const setBotStatus = (adminCookie: string, botId: string, status: string) =>
    request(app)
      .patch(`/api/admin/bots/${botId}/status`)
      .set('Cookie', adminCookie)
      .send({ status });

  const setStatus = (cookie: string, id: string, status: 'active' | 'paused') =>
    request(app).patch(`/api/connections/${id}/status`).set('Cookie', cookie).send({ status });

  const markUnusable = (id: string) =>
    ConnectionModel.updateOne({ _id: id }, { $set: { 'account.isUsable': false } });

  it("stops the user's bot when an admin switches the strategy off, and says it was the strategy", async () => {
    const { admin, user, bot, connection } = await setupRunningBot();

    await setBotStatus(admin, bot.id, 'paused');

    const res = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);
    expect(res.body.connection.status).toBe('paused');
    expect(res.body.connection.pauseReason).toBe('strategy_deactivated');
    expect(res.body.connection.bot.status).toBe('paused');
  });

  it('refuses to turn a bot on while its strategy is off - the user cannot override the admin', async () => {
    const { admin, user, bot, connection } = await setupRunningBot();
    await setBotStatus(admin, bot.id, 'paused');

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_NOT_ACTIVE');
    const stored = await ConnectionModel.findById(connection.id);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBe('strategy_deactivated');
  });

  it('keeps the bot off when the strategy comes back, and lets only the owner turn it on', async () => {
    const { admin, user, bot, connection } = await setupRunningBot();
    await setBotStatus(admin, bot.id, 'paused');
    await setBotStatus(admin, bot.id, 'active');

    const afterwards = await request(app)
      .get(`/api/connections/${connection.id}`)
      .set('Cookie', user);
    expect(afterwards.body.connection.status).toBe('paused');
    expect(afterwards.body.connection.pauseReason).toBe('strategy_deactivated');

    const resumed = await setStatus(user, connection.id, 'active');

    expect(resumed.status).toBe(200);
    expect(resumed.body.connection.status).toBe('active');
    expect(resumed.body.connection.pauseReason).toBeUndefined();
  });

  it('clears the reason once the owner acts, so a later pause is theirs', async () => {
    const { admin, user, bot, connection } = await setupRunningBot();
    await setBotStatus(admin, bot.id, 'paused');
    await setBotStatus(admin, bot.id, 'active');
    await setStatus(user, connection.id, 'active');

    const paused = await setStatus(user, connection.id, 'paused');

    expect(paused.status).toBe(200);
    expect(paused.body.connection.pauseReason).toBeUndefined();
    expect((await ConnectionModel.findById(connection.id))?.pauseReason).toBeUndefined();
  });

  it('refuses to turn a bot on when its sub-account is no longer usable', async () => {
    const { user, connection } = await setupRunningBot();
    await setStatus(user, connection.id, 'paused');
    await markUnusable(connection.id);

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_NOT_USABLE');
    expect((await ConnectionModel.findById(connection.id))?.status).toBe('paused');
  });

  it('does not turn a bot on whose sub-account became unusable between the check and the write', async () => {
    const { user, connection } = await setupRunningBot();
    await setStatus(user, connection.id, 'paused');
    // The account is marked unusable exactly between our guard and our write.
    const write = ConnectionModel.findOneAndUpdate.bind(ConnectionModel);
    vi.spyOn(ConnectionModel, 'findOneAndUpdate').mockImplementationOnce((async (
      ...args: Parameters<typeof write>
    ) => {
      await markUnusable(connection.id);
      return write(...args);
    }) as unknown as typeof ConnectionModel.findOneAndUpdate);

    const res = await setStatus(user, connection.id, 'active');

    // Told why - not a vague "changed" - and nothing was turned on.
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_NOT_USABLE');
    expect((await ConnectionModel.findById(connection.id))?.status).toBe('paused');
  });

  it('always lets the owner turn a bot off, even when its sub-account is unusable', async () => {
    const { user, connection } = await setupRunningBot();
    await markUnusable(connection.id);

    const res = await setStatus(user, connection.id, 'paused');

    expect(res.status).toBe(200);
    expect(res.body.connection.status).toBe('paused');
  });

  it('puts the bot straight back when the strategy is switched off between the check and the write', async () => {
    const { user, bot, connection } = await setupRunningBot();
    await setStatus(user, connection.id, 'paused');
    // The admin's switch-off lands exactly between our guard and our write.
    const write = ConnectionModel.findOneAndUpdate.bind(ConnectionModel);
    vi.spyOn(ConnectionModel, 'findOneAndUpdate').mockImplementationOnce((async (
      ...args: Parameters<typeof write>
    ) => {
      await BotModel.updateOne({ _id: bot.id }, { $set: { status: 'paused' } });
      return write(...args);
    }) as unknown as typeof ConnectionModel.findOneAndUpdate);

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_NOT_ACTIVE');
    const stored = await ConnectionModel.findById(connection.id);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBe('strategy_deactivated');
  });

  it('turns a bot on normally when the strategy is active and the sub-account is usable', async () => {
    const { user, connection } = await setupRunningBot();
    await setStatus(user, connection.id, 'paused');

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(200);
    expect(res.body.connection.status).toBe('active');
  });
});

describe('POST /api/connections - an account that is being deleted', () => {
  it('leaves no bot behind when the account was claimed for deletion while the key was being verified', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user, userId } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);

    const res = await startBot(user, bot.id, { apiKey: 'account-closes-key' });

    expect(res.status).toBe(401);
    // Nothing is left to trade for an account that is going away - and no key with it.
    expect(await ConnectionModel.countDocuments({ userId })).toBe(0);
    // Said in the log, so the consent that was recorded for it is not left unexplained.
    await waitForAuditEntry({
      action: 'connection.create',
      outcome: 'failure',
      'metadata.reason': 'account_not_active',
    });
  });
});
