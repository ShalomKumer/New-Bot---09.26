import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { ExchangeAdapterError, type ExchangeAdapter } from '../../exchanges/adapter.js';
import {
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BotModel } from '../bots/bot.model.js';
import { ConnectionModel } from '../connections/connection.model.js';
import {
  decryptSecret,
  loadEncryptionKey,
  type EncryptedSecret,
} from '../../platform/crypto/secret-box.js';
import { UserModel } from '../users/user.model.js';
import { ExchangeAccountModel } from './exchange-account.model.js';

useMemoryMongo();

const env = createTestEnv();

/**
 * A fake Binance adapter, keyed entirely off the `apiKey` value so every test
 * can pick its own outcome without shared mutable state:
 * - "withdraw-key"     -> canTrade + canWithdraw (must be refused)
 * - "no-trade-key"     -> neither permission (must be refused)
 * - "throws-key"       -> the exchange itself rejects the key (adapter throws)
 * - "unreachable-key"  -> the exchange could not be reached (typed, retryable)
 * - "missing-id-key"        -> a broken adapter that does not say whose key this is
 * - "long-id-key"           -> a broken adapter whose account id is far too long
 * - "padded-id-key"         -> reports the same account as the default key, id padded with spaces
 * - "number-id-key"         -> a broken adapter whose account id is not even a string
 * - "max-id-key"            -> an account id of exactly the longest length allowed (64)
 * - anything else      -> a normal trade-only key
 *
 * The account id the "exchange" reports is derived from the key, so two different keys are two
 * different sub-accounts and the same key is always the same one - like a real exchange.
 */
const fakeBinanceAdapter: ExchangeAdapter = {
  id: 'binance',
  verifyApiKey: async ({ apiKey }) => {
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
    if (apiKey === 'padded-id-key') {
      return { accountId: '  uid-of-a-valid-looking-key  ', canTrade: true, canWithdraw: false };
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
const registerUser = async (email: string, displayName = 'Shalom', targetApp: typeof app = app) => {
  const res = await request(targetApp)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieHeader(res), userId };
};

const validAccount = (overrides: Record<string, unknown> = {}) => ({
  exchange: 'binance',
  label: 'BTC bot sub-account',
  subAccountRef: 'sub-1',
  apiKey: 'a-valid-looking-key',
  apiSecret: 'a-valid-looking-secret',
  ...overrides,
});

const createAccount = (cookie: string, overrides: Record<string, unknown> = {}) =>
  request(app).post('/api/exchange-accounts').set('Cookie', cookie).send(validAccount(overrides));

describe('POST /api/exchange-accounts', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app).post('/api/exchange-accounts').send(validAccount());
    expect(res.status).toBe(401);
  });

  it('refuses a signed-in user whose email is not verified', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'unverified@example.com', password: PASSWORD, displayName: 'Shalom' });
    const res2 = await createAccount(cookieHeader(res));
    expect(res2.status).toBe(403);
    expect(res2.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('verifies the key, encrypts it, and never returns the secret fields', async () => {
    const { cookie, userId } = await registerUser('shalom@example.com');

    const res = await createAccount(cookie);

    expect(res.status).toBe(201);
    expect(res.body.exchangeAccount).toMatchObject({
      exchange: 'binance',
      label: 'BTC bot sub-account',
      subAccountRef: 'sub-1',
      permissions: { canTrade: true, canWithdraw: false },
    });
    expect(res.body.exchangeAccount.apiKeyEncrypted).toBeUndefined();
    expect(res.body.exchangeAccount.apiSecretEncrypted).toBeUndefined();

    const stored = await ExchangeAccountModel.findById(res.body.exchangeAccount.id).select(
      '+apiKeyEncrypted +apiSecretEncrypted',
    );
    expect(JSON.stringify(stored?.apiKeyEncrypted)).not.toContain('a-valid-looking-key');
    expect(JSON.stringify(stored?.apiSecretEncrypted)).not.toContain('a-valid-looking-secret');

    // Audit writes are fire-and-forget; give them a tick to land.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(
      await AuditLogModel.countDocuments({
        action: 'exchange_account.create',
        actorUserId: userId,
      }),
    ).toBe(1);
  });

  it('refuses a key with withdrawal permission, and saves nothing', async () => {
    const { cookie, userId } = await registerUser('shalom@example.com');

    const res = await createAccount(cookie, { apiKey: 'withdraw-key' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('WITHDRAWAL_PERMISSION_DETECTED');
    expect(await ExchangeAccountModel.countDocuments()).toBe(0);
    // Audit writes are fire-and-forget; give them a tick to land.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(
      await AuditLogModel.countDocuments({
        action: 'exchange_account.create',
        outcome: 'failure',
        actorUserId: userId,
        'metadata.reason': 'withdrawal_permission',
      }),
    ).toBe(1);
  });

  it('refuses a key that cannot trade', async () => {
    const { cookie } = await registerUser('shalom@example.com');

    const res = await createAccount(cookie, { apiKey: 'no-trade-key' });

    expect(res.status).toBe(422);
    expect(await ExchangeAccountModel.countDocuments()).toBe(0);
  });

  it("never leaks the exchange's own error text when it rejects the key", async () => {
    const { cookie } = await registerUser('shalom@example.com');

    const res = await createAccount(cookie, { apiKey: 'throws-key' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EXCHANGE_KEY_REJECTED');
    expect(JSON.stringify(res.body)).not.toContain('raw internal detail');
    expect(await ExchangeAccountModel.countDocuments()).toBe(0);
  });

  it('answers 503 when no adapter is registered for the exchange yet', async () => {
    const { cookie } = await registerUser('shalom2@example.com', 'Shalom', appWithNoAdapters);

    const res = await request(appWithNoAdapters)
      .post('/api/exchange-accounts')
      .set('Cookie', cookie)
      .send(validAccount());

    expect(res.status).toBe(503);
    expect(await ExchangeAccountModel.countDocuments()).toBe(0);
  });

  it('answers a retryable 503, not a 422, when the exchange is merely unreachable', async () => {
    const { cookie } = await registerUser('shalom@example.com');

    const res = await createAccount(cookie, { apiKey: 'unreachable-key' });

    expect(res.status).toBe(503);
    expect(await ExchangeAccountModel.countDocuments()).toBe(0);
  });

  it('rejects a duplicate sub-account for the same user', async () => {
    const { cookie } = await registerUser('shalom@example.com');
    expect((await createAccount(cookie)).status).toBe(201);

    const res = await createAccount(cookie, { label: 'A second label' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
  });

  it('lets two different users use the same label and reference for their own sub-accounts', async () => {
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

    expect((await createAccount(alice)).status).toBe(201);
    expect((await createAccount(bob, { apiKey: 'bobs-valid-looking-key' })).status).toBe(201);
  });

  describe('one sub-account is one connection, whatever it is called', () => {
    it("stores the exchange's id for the account, and never shows it to the client", async () => {
      const { cookie } = await registerUser('shalom@example.com');

      const res = await createAccount(cookie);

      expect(res.status).toBe(201);
      expect(JSON.stringify(res.body)).not.toContain('uid-of-');
      expect(res.body.exchangeAccount.exchangeUid).toBeUndefined();
      const stored = await ExchangeAccountModel.findById(res.body.exchangeAccount.id);
      expect(stored?.exchangeUid).toBe('uid-of-a-valid-looking-key');
    });

    it('refuses the same sub-account under a different name and reference', async () => {
      const { cookie, userId } = await registerUser('shalom@example.com');
      expect((await createAccount(cookie)).status).toBe(201);

      // Same key, so the exchange says it is the same account - however it was typed.
      const res = await createAccount(cookie, {
        label: 'Another name',
        subAccountRef: 'a-completely-different-reference',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
      expect(await ExchangeAccountModel.countDocuments({ userId })).toBe(1);
    });

    it('refuses a sub-account another user already connected, and leaves theirs alone', async () => {
      const { cookie: alice, userId: aliceId } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob, userId: bobId } = await registerUser('bob@example.com', 'Bob');
      const first = await createAccount(alice);
      expect(first.status).toBe(201);

      const res = await createAccount(bob, { subAccountRef: 'bobs-spelling-of-it' });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_TAKEN');
      expect(await ExchangeAccountModel.countDocuments({ userId: bobId })).toBe(0);
      const aliceAccounts = await ExchangeAccountModel.find({ userId: aliceId });
      expect(aliceAccounts.map((a) => a.id)).toEqual([first.body.exchangeAccount.id]);
    });

    it('does not tell the second user anything about the first', async () => {
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      await createAccount(alice, { label: 'Alices private label' });

      const res = await createAccount(bob);

      const text = JSON.stringify(res.body);
      expect(text).not.toContain('Alice');
      expect(text).not.toContain('alice@example.com');
    });

    it('records the attempt in the audit log', async () => {
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob, userId: bobId } = await registerUser('bob@example.com', 'Bob');
      await createAccount(alice);

      await createAccount(bob);

      await waitForAuditEntry({
        action: 'exchange_account.create',
        outcome: 'failure',
        actorUserId: bobId,
        'metadata.reason': 'sub_account_already_connected',
      });
    });

    it('lets exactly one of two simultaneous requests win', async () => {
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');

      const [a, b] = await Promise.all([createAccount(alice), createAccount(bob)]);

      expect([a.status, b.status].sort()).toEqual([201, 409]);
      expect(await ExchangeAccountModel.countDocuments()).toBe(1);
    });

    it('frees the sub-account when its owner removes it', async () => {
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      const first = await createAccount(alice);
      const removed = await request(app)
        .delete(`/api/exchange-accounts/${first.body.exchangeAccount.id}`)
        .set('Cookie', alice);
      expect(removed.status).toBe(204);

      expect((await createAccount(bob)).status).toBe(201);
    });

    it('treats an id that differs only by padding as the same sub-account', async () => {
      const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
      const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
      expect((await createAccount(alice)).status).toBe(201);

      const res = await createAccount(bob, { apiKey: 'padded-id-key' });

      expect(res.status).toBe(409);
      expect(await ExchangeAccountModel.countDocuments()).toBe(1);
    });

    it('lets one user keep two different sub-accounts under the same typed reference', async () => {
      const { cookie } = await registerUser('shalom@example.com');

      expect((await createAccount(cookie)).status).toBe(201);
      const second = await createAccount(cookie, { apiKey: 'a-second-valid-looking-key' });

      expect(second.status).toBe(201);
    });

    it('trims a key pasted with stray whitespace, so what is verified is what is stored', async () => {
      const { cookie } = await registerUser('shalom@example.com');

      const res = await createAccount(cookie, {
        apiKey: '  a-valid-looking-key\n',
        apiSecret: ' a-valid-looking-secret ',
      });

      expect(res.status).toBe(201);
      const id = res.body.exchangeAccount.id as string;
      const stored = await ExchangeAccountModel.findById(id).select(
        '+apiKeyEncrypted +apiSecretEncrypted',
      );
      // The fake derives the id from the key it was given: no padding reached the adapter.
      expect(stored?.exchangeUid).toBe('uid-of-a-valid-looking-key');
      // And what is stored, once decrypted, is the trimmed key and secret - the very values the
      // exchange verified, so a later signed order is signed with a secret that works.
      const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);
      expect(
        decryptSecret(
          encryptionKey,
          stored!.apiKeyEncrypted as EncryptedSecret,
          `exchange-account:${id}:apiKeyEncrypted`,
        ),
      ).toBe('a-valid-looking-key');
      expect(
        decryptSecret(
          encryptionKey,
          stored!.apiSecretEncrypted as EncryptedSecret,
          `exchange-account:${id}:apiSecretEncrypted`,
        ),
      ).toBe('a-valid-looking-secret');
    });

    it('refuses an account id longer than the model allows, with a 422 and nothing saved', async () => {
      const { cookie } = await registerUser('shalom@example.com');

      const res = await createAccount(cookie, { apiKey: 'long-id-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_KEY_REJECTED');
      expect(await ExchangeAccountModel.countDocuments()).toBe(0);
    });

    it('accepts an account id of exactly the longest length allowed', async () => {
      const { cookie } = await registerUser('shalom@example.com');

      expect((await createAccount(cookie, { apiKey: 'max-id-key' })).status).toBe(201);
    });

    it('refuses an account id that is not a string, with a 422 and nothing saved', async () => {
      const { cookie } = await registerUser('shalom@example.com');

      const res = await createAccount(cookie, { apiKey: 'number-id-key' });

      expect(res.status).toBe(422);
      expect(await ExchangeAccountModel.countDocuments()).toBe(0);
    });

    it('refuses an adapter that cannot say whose key it is, and saves nothing', async () => {
      const { cookie } = await registerUser('shalom@example.com');

      const res = await createAccount(cookie, { apiKey: 'missing-id-key' });

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('EXCHANGE_KEY_REJECTED');
      expect(await ExchangeAccountModel.countDocuments()).toBe(0);
    });
  });

  it('rejects malformed input', async () => {
    const { cookie } = await registerUser('shalom@example.com');
    const bodies = [
      {},
      validAccount({ exchange: 'coinbase' }),
      validAccount({ label: '' }),
      validAccount({ subAccountRef: '' }),
      validAccount({ apiKey: 'short' }),
      validAccount({ apiSecret: 'short' }),
      validAccount({ permissions: { canWithdraw: false } }),
    ];
    for (const body of bodies) {
      const res = await request(app)
        .post('/api/exchange-accounts')
        .set('Cookie', cookie)
        .send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
  });

  it('rejects a non-JSON body', async () => {
    const { cookie } = await registerUser('shalom@example.com');
    const res = await request(app)
      .post('/api/exchange-accounts')
      .set('Cookie', cookie)
      .set('Content-Type', 'text/plain')
      .send('exchange=binance');
    expect(res.status).toBe(415);
  });
});

describe('GET /api/exchange-accounts and /:id', () => {
  it("only ever lists the caller's own accounts", async () => {
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    await createAccount(alice);
    await createAccount(bob, { subAccountRef: 'bobs-sub', apiKey: 'bobs-valid-looking-key' });

    const res = await request(app).get('/api/exchange-accounts').set('Cookie', alice);

    expect(res.status).toBe(200);
    expect(res.body.exchangeAccounts).toHaveLength(1);
    expect(res.body.exchangeAccounts[0].subAccountRef).toBe('sub-1');
  });

  it("never shows the exchange's account id, in a list or on one account", async () => {
    const { cookie } = await registerUser('shalom@example.com');
    const created = (await createAccount(cookie)).body.exchangeAccount;

    const list = await request(app).get('/api/exchange-accounts').set('Cookie', cookie);
    const one = await request(app)
      .get(`/api/exchange-accounts/${created.id}`)
      .set('Cookie', cookie);
    const renamed = await request(app)
      .patch(`/api/exchange-accounts/${created.id}`)
      .set('Cookie', cookie)
      .send({ label: 'Renamed' });

    for (const res of [list, one, renamed]) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain('uid-of-');
      expect(JSON.stringify(res.body)).not.toContain('exchangeUid');
    }
  });

  it("404s for another user's account instead of leaking that it exists", async () => {
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const account = (await createAccount(alice)).body.exchangeAccount;

    const res = await request(app).get(`/api/exchange-accounts/${account.id}`).set('Cookie', bob);

    expect(res.status).toBe(404);
  });
});

describe('PATCH /api/exchange-accounts/:id', () => {
  it('updates the label', async () => {
    const { cookie } = await registerUser('shalom@example.com');
    const account = (await createAccount(cookie)).body.exchangeAccount;

    const res = await request(app)
      .patch(`/api/exchange-accounts/${account.id}`)
      .set('Cookie', cookie)
      .send({ label: 'Renamed' });

    expect(res.status).toBe(200);
    expect(res.body.exchangeAccount.label).toBe('Renamed');
  });

  it("refuses to update another user's account", async () => {
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const account = (await createAccount(alice)).body.exchangeAccount;

    const res = await request(app)
      .patch(`/api/exchange-accounts/${account.id}`)
      .set('Cookie', bob)
      .send({ label: 'Hijacked' });

    expect(res.status).toBe(404);
  });
});

describe('DELETE /api/exchange-accounts/:id', () => {
  it('deletes an account that is not connected to any bot', async () => {
    const { cookie } = await registerUser('shalom@example.com');
    const account = (await createAccount(cookie)).body.exchangeAccount;

    const res = await request(app)
      .delete(`/api/exchange-accounts/${account.id}`)
      .set('Cookie', cookie);

    expect(res.status).toBe(204);
    expect(await ExchangeAccountModel.findById(account.id)).toBeNull();
  });

  it('refuses to delete an account that is connected to a bot', async () => {
    const { cookie, userId } = await registerUser('shalom@example.com');
    const account = (await createAccount(cookie)).body.exchangeAccount;
    const bot = await BotModel.create({
      key: 'a-connected-bot',
      name: 'A bot',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      webhookSecretEncrypted: { v: 1, iv: 'iv', ciphertext: 'ct', tag: 'tag' },
      createdBy: userId,
    });
    await ConnectionModel.create({ userId, botId: bot._id, exchangeAccountId: account.id });

    const res = await request(app)
      .delete(`/api/exchange-accounts/${account.id}`)
      .set('Cookie', cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_CONNECTED');
    expect(await ExchangeAccountModel.findById(account.id)).not.toBeNull();
  });
});
