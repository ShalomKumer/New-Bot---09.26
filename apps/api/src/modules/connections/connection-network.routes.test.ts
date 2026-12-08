import { Types } from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import {
  ACCEPTED_LEGAL,
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  RISK_ACCEPTED,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { UserModel } from '../users/user.model.js';
import { loadEncryptionKey } from '../../platform/crypto/secret-box.js';
import { createAccountTagger } from './connection.tag.js';
import { ConnectionModel } from './connection.model.js';
import type { SymbolMarket } from '../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const PASSWORD = 'correct horse battery staple';

/** How many times each market's adapter was asked: a bot of one market must never reach the other's. */
const asked = { testnet: 0, mainnet: 0 };

const adapterOf = (network: 'testnet' | 'mainnet'): ExchangeKeyVerifier & SymbolMarket => ({
  id: 'binance',
  network,
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => {
    asked[network] += 1;
    // Each market numbers its accounts on its own, so the same key names a different account on each.
    return {
      accountId: `${network}-uid-of-${apiKey}`,
      canTrade: true,
      canWithdraw: false,
      // The real market's adapter reads the key's own permissions; a key it did not verify is not kept.
      ...(network === 'mainnet' ? { keyScope: 'verified' as const } : {}),
    };
  },
});

const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [adapterOf('testnet'), adapterOf('mainnet')],
});

beforeEach(() => {
  asked.testnet = 0;
  asked.mainnet = 0;
});

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieOf(res), userId };
};

let strategyCounter = 0;

const createActiveStrategy = async () => {
  const admin = await registerUser(`admin-${String((strategyCounter += 1))}@example.com`);
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, env);
  const created = await request(app)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({
      key: `network-bot-${strategyCounter}`,
      name: 'Network bot',
      symbol: 'BTCUSDT',
      timeframe: '1D',
    });
  expect(created.status).toBe(201);
  await request(app)
    .patch(`/api/admin/bots/${created.body.bot.id}/status`)
    .set('Cookie', admin.cookie)
    .send({ status: 'active' });
  return created.body.bot as { id: string };
};

/** A person with one bot, started the way the pages start it (no network named), on the key `KEY`. */
const KEY = 'a-valid-looking-key-1';
const setup = async () => {
  const strategy = await createActiveStrategy();
  const { cookie, userId } = await registerUser('shalom@example.com');
  const started = await request(app).post('/api/connections').set('Cookie', cookie).send({
    botId: strategy.id,
    exchange: 'binance',
    label: 'BTC sub-account',
    subAccountRef: 'sub-1',
    apiKey: KEY,
    apiSecret: 'a-valid-looking-secret',
    riskAccepted: RISK_ACCEPTED,
    mode: 'manual',
  });
  expect(started.status).toBe(201);
  return { cookie, userId, strategy, started, id: started.body.connection.id as string };
};

describe('starting a bot names a network', () => {
  it('starts on the testnet when nothing says otherwise, asks only the testnet, and says so everywhere it records the bot', async () => {
    const { started, userId, id } = await setup();

    expect(started.body.connection.account.network).toBe('testnet');
    expect((await ConnectionModel.findById(id).lean())?.account.network).toBe('testnet');
    expect(asked).toEqual({ testnet: 1, mainnet: 0 });
    const entry = await waitForAuditEntry({ action: 'connection.create', actorUserId: userId });
    expect(entry.metadata).toMatchObject({ network: 'testnet' });
  });
});

describe('a bot stays on the network it was started on', () => {
  it('asks the adapter of its own network when its key is replaced, never the real market’s, and keeps the network', async () => {
    const { cookie, id } = await setup();
    asked.testnet = 0;

    const res = await request(app)
      .put(`/api/connections/${id}/account/key`)
      .set('Cookie', cookie)
      .send({ apiKey: KEY, apiSecret: 'a-brand-new-valid-secret' });

    expect(res.status).toBe(200);
    expect(asked).toEqual({ testnet: 1, mainnet: 0 });
    expect(res.body.connection.account.network).toBe('testnet');
    expect((await ConnectionModel.findById(id).lean())?.account.network).toBe('testnet');
  });

  it('asks the adapter of its own network when a new account is checked, and moves to an account of the same network - the whole account is written, so the network must be in it', async () => {
    const { cookie, id } = await setup();
    const shown = await request(app).get(`/api/connections/${id}`).set('Cookie', cookie);
    const token = shown.body.connection.account.token as string;
    asked.testnet = 0;
    const newAccount = {
      exchange: 'binance',
      apiKey: 'another-valid-looking-key',
      apiSecret: 'another-valid-secret',
    };

    const checked = await request(app)
      .post(`/api/connections/${id}/account/check`)
      .set('Cookie', cookie)
      .send(newAccount);
    expect(checked.status).toBe(200);
    expect(asked).toEqual({ testnet: 1, mainnet: 0 });

    const moved = await request(app)
      .put(`/api/connections/${id}/account`)
      .set('Cookie', cookie)
      .send({
        ...newAccount,
        label: 'Another sub-account',
        subAccountRef: 'sub-2',
        expectedAccount: token,
      });

    expect(moved.status).toBe(200);
    expect(asked.mainnet).toBe(0);
    // The account is written as ONE value: the network must be in it, or the move would erase it from the stored bot.
    const stored = await ConnectionModel.findById(id).lean();
    expect(stored?.account.network).toBe('testnet');
    expect(stored?.account.exchangeUid).toBe('testnet-uid-of-another-valid-looking-key');
    expect(moved.body.connection.account.network).toBe('testnet');
    const entry = await waitForAuditEntry({ action: 'connection.account_switch' });
    expect(entry.metadata).toMatchObject({ network: 'testnet' });
  });
});

describe('the network of a bot is never taken from a request', () => {
  it.each([
    [
      'replacing the key',
      'put',
      '/account/key',
      { apiKey: KEY, apiSecret: 'a-brand-new-valid-secret' },
    ],
    [
      'moving the bot',
      'put',
      '/account',
      {
        exchange: 'binance',
        label: 'x',
        subAccountRef: 'y',
        apiKey: 'another-valid-key',
        apiSecret: 'another-secret',
        expectedAccount: 'a'.repeat(32),
      },
    ],
    [
      'asking about an account',
      'post',
      '/account/check',
      { exchange: 'binance', apiKey: 'another-valid-key', apiSecret: 'another-secret' },
    ],
    ['changing the status', 'patch', '/status', { status: 'paused' }],
    ['changing the mode', 'put', '/mode', { mode: 'manual' }],
  ] as const)(
    'is refused in the body of %s, and the bot stays on the testnet',
    async (_name, verb, path, body) => {
      const { cookie, id } = await setup();
      asked.testnet = 0;

      const res = await request(app)
        [verb](`/api/connections/${id}${path}`)
        .set('Cookie', cookie)
        .send({ ...body, network: 'mainnet' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(asked).toEqual({ testnet: 0, mainnet: 0 });
      expect((await ConnectionModel.findById(id).lean())?.account.network).toBe('testnet');
    },
  );
});

describe('the same number on the two networks', () => {
  it('is two accounts: a bot of the real market may hold the number a testnet bot holds, a second bot of the same market may not, and the tag tells them apart', async () => {
    const { id, userId } = await setup();
    const bot = (await ConnectionModel.findById(id))!;
    const { exchange, exchangeUid } = bot.account;

    await expect(
      ConnectionModel.create({
        userId: new Types.ObjectId(userId),
        botId: new Types.ObjectId(),
        account: connectionAccountFixture({ exchange, exchangeUid, network: 'mainnet' }),
      }),
    ).resolves.toBeDefined();
    await expect(
      ConnectionModel.create({
        userId: new Types.ObjectId(userId),
        botId: new Types.ObjectId(),
        account: connectionAccountFixture({ exchange, exchangeUid, network: 'testnet' }),
      }),
    ).rejects.toThrow(/E11000/);

    const tag = (network: string) =>
      createAccountTagger(loadEncryptionKey(env.ENCRYPTION_KEY))({
        _id: bot._id,
        account: { exchange, network, exchangeUid },
      } as never);
    expect(tag('testnet')).not.toBe(tag('mainnet'));
  });
});
