import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import {
  ExchangeAdapterError,
  type ExchangeAdapter,
  type ExchangeKeyInfo,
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
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BotModel } from '../bots/bot.model.js';
import { UserModel } from '../users/user.model.js';
import { ConnectionModel } from './connection.model.js';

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
 * - anything else      -> a normal trade-only key
 *
 * The account id the "exchange" reports is derived from the key, so two different keys are two
 * different sub-accounts and the same key is always the same one - like a real exchange.
 * `exchangeCalls` counts every question asked, so a test can prove the exchange was never asked.
 */
const fakeBinanceAdapter: ExchangeAdapter = {
  id: 'binance',
  verifyApiKey: async ({ apiKey }) => {
    exchangeCalls += 1;
    if (apiKey === 'throws-key') throw new Error('exchange says: nope (raw internal detail)');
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
    const accountId = `uid-of-${apiKey}`;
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
    .send({ email, password: PASSWORD, displayName });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieHeader(res), userId };
};

const registerAdmin = async (email = 'admin@example.com') => {
  const { cookie, userId } = await registerUser(email, 'Admin');
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  return { cookie, userId };
};

let botCounter = 0;

/** A published, active strategy. `supportedExchanges` defaults to binance only. */
const createActiveBot = async (adminCookie: string, overrides: Record<string, unknown> = {}) => {
  botCounter += 1;
  const created = await request(app)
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
  const activated = await request(app)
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
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'unverified@example.com', password: PASSWORD, displayName: 'Shalom' });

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
      label: 'My BTC sub-account',
      subAccountRef: 'sub-main',
      isUsable: true,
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
      const bot = await createActiveBot(admin, { supportedExchanges: ['bybit'] });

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
      await new Promise((resolve) => setTimeout(resolve, 150));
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
    const renamed = await request(app)
      .patch(`/api/connections/${id}/account`)
      .set('Cookie', user)
      .send({ label: 'My account' });
    return {
      bot,
      connections: [
        created.body.connection,
        fetched.body.connection,
        listed.body.connections[0],
        toggled.body.connection,
        renamed.body.connection,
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
    };
    for (const connection of connections) expect(connection.bot).toEqual(expected);
  });

  it('describes the sub-account on every answer - and nothing more', async () => {
    const { connections } = await everyAnswer();

    for (const connection of connections) {
      expect(connection.account).toEqual({
        exchange: 'binance',
        label: 'My account',
        subAccountRef: 'sub-main',
        isUsable: true,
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

describe('PATCH /api/connections/:id/account', () => {
  const rename = (cookie: string, id: string, body: Record<string, unknown>) =>
    request(app).patch(`/api/connections/${id}/account`).set('Cookie', cookie).send(body);

  it('renames the sub-account, and records it', async () => {
    const { user, userId, connection } = await setupRunningBot();

    const res = await rename(user, connection.id, { label: '  Renamed  ' });

    expect(res.status).toBe(200);
    expect(res.body.connection.account.label).toBe('Renamed');
    expect((await ConnectionModel.findById(connection.id))?.account.label).toBe('Renamed');
    await waitForAuditCount(
      { action: 'connection.account_rename', actorUserId: userId, targetId: connection.id },
      1,
    );
  });

  it("404s renaming another user's sub-account, and leaves it as it was", async () => {
    const { connection } = await setupRunningBot();
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

    const res = await rename(bob, connection.id, { label: 'Hijacked' });

    expect(res.status).toBe(404);
    expect((await ConnectionModel.findById(connection.id))?.account.label).toBe(
      'BTC bot sub-account',
    );
  });

  it('404s for a malformed id', async () => {
    const { user } = await setupRunningBot();

    expect((await rename(user, 'not-an-id', { label: 'Renamed' })).status).toBe(404);
  });

  it('changes nothing but the label', async () => {
    const { user, connection } = await setupRunningBot();
    const bodies = [
      { label: '' },
      { label: 'x'.repeat(81) },
      { label: 'Renamed', exchange: 'bybit' },
      { label: 'Renamed', subAccountRef: 'another-ref' },
      { label: 'Renamed', isUsable: true },
      { label: 'Renamed', apiKey: 'a-replacement-key' },
    ];
    for (const body of bodies) {
      expect((await rename(user, connection.id, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await ConnectionModel.findById(connection.id))?.account).toMatchObject({
      exchange: 'binance',
      label: 'BTC bot sub-account',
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
