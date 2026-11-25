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
import { accountTokenOf } from './connection.helpers.js';
import { ConnectionModel } from './connection.model.js';

useMemoryMongo();

const env = createTestEnv();
const PASSWORD = 'correct horse battery staple';

/** How many times each market's adapter was asked: a bot of one market must never reach the other's. */
const asked = { testnet: 0, mainnet: 0 };

const adapterOf = (network: 'testnet' | 'mainnet'): ExchangeKeyVerifier => ({
  id: 'binance',
  network,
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

/** What a bot of the real market looks like in the database: the same bot, on the other network, with that network's number for its key. */
const moveToMainnet = (id: string) =>
  ConnectionModel.updateOne(
    { _id: id },
    { $set: { 'account.network': 'mainnet', 'account.exchangeUid': `mainnet-uid-of-${KEY}` } },
  );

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
  it('asks the adapter of its own network when its key is replaced, and keeps the network', async () => {
    const { cookie, id } = await setup();
    await moveToMainnet(id);
    asked.testnet = 0;
    asked.mainnet = 0;

    const res = await request(app)
      .put(`/api/connections/${id}/account/key`)
      .set('Cookie', cookie)
      .send({ apiKey: KEY, apiSecret: 'a-brand-new-valid-secret' });

    expect(res.status).toBe(200);
    expect(asked).toEqual({ testnet: 0, mainnet: 1 });
    expect(res.body.connection.account.network).toBe('mainnet');
    expect((await ConnectionModel.findById(id).lean())?.account.network).toBe('mainnet');
  });

  it('asks the adapter of its own network when a new account is checked, and moves it to an account of the same network', async () => {
    const { cookie, id } = await setup();
    await moveToMainnet(id);
    const shown = await request(app).get(`/api/connections/${id}`).set('Cookie', cookie);
    const token = shown.body.connection.account.token as string;
    asked.testnet = 0;
    asked.mainnet = 0;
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
    expect(asked).toEqual({ testnet: 0, mainnet: 1 });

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
    expect(asked.testnet).toBe(0);
    // The whole account is written as one value: the network must be in it, or the move would erase it.
    const stored = await ConnectionModel.findById(id).lean();
    expect(stored?.account.network).toBe('mainnet');
    expect(stored?.account.exchangeUid).toBe('mainnet-uid-of-another-valid-looking-key');
    expect(moved.body.connection.account.network).toBe('mainnet');
    const entry = await waitForAuditEntry({ action: 'connection.account_switch' });
    expect(entry.metadata).toMatchObject({ network: 'mainnet' });
  });

  it('answers that the exchange is not available when the bot’s own network has no adapter - it never falls back to the other market', async () => {
    const { cookie, id } = await setup();
    await moveToMainnet(id);
    const testnetOnly = createApp({
      env,
      logger: createTestLogger(env),
      isDatabaseConnected: () => true,
      exchangeAdapters: [adapterOf('testnet')],
    });
    asked.testnet = 0;
    asked.mainnet = 0;

    const res = await request(testnetOnly)
      .put(`/api/connections/${id}/account/key`)
      .set('Cookie', cookie)
      .send({ apiKey: KEY, apiSecret: 'a-brand-new-valid-secret' });

    expect(res.status).toBe(503);
    expect(asked).toEqual({ testnet: 0, mainnet: 0 });
  });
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
      accountTokenOf({ _id: bot._id, account: { exchange, network, exchangeUid } } as never);
    expect(tag('testnet')).not.toBe(tag('mainnet'));
  });
});
