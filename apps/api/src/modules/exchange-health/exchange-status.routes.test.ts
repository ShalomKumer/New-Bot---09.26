import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { exchangeOutageViewSchema, type OrderStatus } from '@app/shared';
import { createApp } from '../../app.js';
import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import { ExchangeHealthModel, OrderModel } from '../../platform/db/models.js';
import { orderContextFixture, seedSignal } from '../../test/engine-fixtures.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  RISK_ACCEPTED,
  useMemoryMongo,
} from '../../test/helpers.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { clientOrderIdFor } from '../orders/client-order-id.js';
import { UserModel } from '../users/user.model.js';
import type { SymbolMarket } from '../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const PASSWORD = 'correct horse battery staple';

const adapter: ExchangeKeyVerifier & SymbolMarket = {
  id: 'binance',
  network: 'testnet',
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => ({
    accountId: `uid-of-${apiKey}`,
    canTrade: true,
    canWithdraw: false,
  }),
};

const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [adapter],
});

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string, verified = true) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  if (verified) await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieOf(res), userId };
};

let strategyCounter = 0;
let keyCounter = 0;

const createStrategy = async () => {
  const admin = await registerUser(`status-admin-${String((strategyCounter += 1))}@example.com`);
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, env);
  const created = await request(app)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({
      key: `status-bot-${String(strategyCounter)}`,
      name: 'Status bot',
      symbol: 'BTCUSDT',
      timeframe: '1D',
    });
  expect(created.status).toBe(201);
  await request(app)
    .patch(`/api/admin/bots/${created.body.bot.id as string}/status`)
    .set('Cookie', admin.cookie)
    .send({ status: 'active' });
  return created.body.bot as { id: string };
};

/** A person with a bot on the testnet, started through the API. */
const personWithBot = async (email: string, strategyId: string) => {
  const person = await registerUser(email);
  keyCounter += 1;
  const started = await request(app)
    .post('/api/connections')
    .set('Cookie', person.cookie)
    .send({
      botId: strategyId,
      exchange: 'binance',
      label: 'BTC sub-account',
      subAccountRef: `status-sub-${String(keyCounter)}`,
      apiKey: `a-valid-looking-key-status-${String(keyCounter)}`,
      apiSecret: 'a-valid-looking-secret',
      riskAccepted: RISK_ACCEPTED,
      mode: 'auto',
    });
  expect(started.status).toBe(201);
  const connection = (await ConnectionModel.findById(started.body.connection.id as string))!;
  return { ...person, connection };
};

type Person = Awaited<ReturnType<typeof personWithBot>>;

/** An order of the bot with the given status, for an alert of `minutesAgo` minutes ago. */
const orderOf = async (
  person: Person,
  strategyId: string,
  status: OrderStatus,
  minutesAgo = 20,
) => {
  const signal = await seedSignal(new Types.ObjectId(strategyId), {
    receivedAt: new Date(Date.now() - minutesAgo * 60_000),
    status: 'completed',
  });
  return OrderModel.create({
    ...orderContextFixture({
      strategyId: new Types.ObjectId(strategyId),
      signalReceivedAt: signal.receivedAt,
      accountExchangeUid: person.connection.account.exchangeUid,
      accountLabel: person.connection.account.label,
    }),
    signalId: signal._id,
    connectionId: person.connection._id,
    userId: person.connection.userId,
    exchange: 'binance',
    symbol: 'BTCUSDT',
    side: 'buy',
    clientOrderId: clientOrderIdFor(signal._id.toString(), person.connection._id.toString()),
    status,
  });
};

const MINUTE = 60_000;

/** The health row of a market, as the worker would have left it. */
const health = (
  state: 'retrying' | 'down' | 'recovering',
  {
    network = 'testnet',
    reachedDown = state !== 'retrying',
    startedAgoMs = 30 * MINUTE,
  }: { network?: 'testnet' | 'mainnet'; reachedDown?: boolean; startedAgoMs?: number } = {},
) =>
  ExchangeHealthModel.create({
    exchange: 'binance',
    network,
    state,
    tries: reachedDown ? 11 : 2,
    startedAt: new Date(Date.now() - startedAgoMs),
    ...(reachedDown ? { downSince: new Date(Date.now() - startedAgoMs + 8 * MINUTE) } : {}),
  });

const statusOf = async (person: { cookie: string }) => {
  const res = await request(app).get('/api/exchange-status').set('Cookie', person.cookie);
  expect(res.status).toBe(200);
  return res.body as { outages: unknown[] };
};

describe('GET /api/exchange-status', () => {
  it('says nothing while the exchanges answer', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-fine@example.com', strategy.id);
    await orderOf(person, strategy.id, 'pending');

    expect(await statusOf(person)).toEqual({ outages: [] });
  });

  it('says nothing of a series that is still trying and has not failed every try', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-trying@example.com', strategy.id);
    await health('retrying');

    expect(await statusOf(person)).toEqual({ outages: [] });
  });

  it('says nothing of a short series that is recovering', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-short@example.com', strategy.id);
    await health('recovering', { reachedDown: false });

    expect(await statusOf(person)).toEqual({ outages: [] });
  });

  it('says an exchange that is down, since when, which of the bots, and what waits for it', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-down@example.com', strategy.id);
    const row = await health('down', { startedAgoMs: 45 * MINUTE });
    const waiting = await orderOf(person, strategy.id, 'pending', 30);
    const asked = await orderOf(person, strategy.id, 'submitted', 40);

    const { outages } = await statusOf(person);

    expect(outages).toEqual([
      {
        exchange: 'binance',
        network: 'testnet',
        state: 'down',
        since: row.startedAt!.toISOString(),
        connectionIds: [person.connection._id.toString()],
        orders: [
          {
            connectionId: person.connection._id.toString(),
            side: 'buy',
            symbol: 'BTCUSDT',
            signalReceivedAt: waiting.signalReceivedAt.toISOString(),
            delivery: 'not_sent',
          },
          {
            connectionId: person.connection._id.toString(),
            side: 'buy',
            symbol: 'BTCUSDT',
            signalReceivedAt: asked.signalReceivedAt.toISOString(),
            delivery: 'unknown',
          },
        ],
      },
    ]);
    expect(() => exchangeOutageViewSchema.parse(outages[0])).not.toThrow();
  });

  it('says an exchange that answers again but is still dealing with what waited', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-recovering@example.com', strategy.id);
    await health('recovering');

    const { outages } = await statusOf(person);

    expect(outages).toHaveLength(1);
    expect(outages[0]).toMatchObject({ state: 'recovering', orders: [] });
  });

  it('shows only orders that still wait for the exchange: not the ones that wait for their owner or are over', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-over@example.com', strategy.id);
    await health('down');
    for (const status of [
      'held',
      'filled',
      'skipped',
      'rejected',
      'failed',
      'unconfirmed',
    ] as const) {
      await orderOf(person, strategy.id, status);
    }

    const { outages } = await statusOf(person);

    expect(outages[0]).toMatchObject({ orders: [] });
  });

  it("never shows another person's bots or orders", async () => {
    const strategy = await createStrategy();
    const mine = await personWithBot('status-mine@example.com', strategy.id);
    const theirs = await personWithBot('status-theirs@example.com', strategy.id);
    await health('down');
    await orderOf(theirs, strategy.id, 'pending');

    const { outages } = await statusOf(mine);

    expect(outages).toHaveLength(1);
    expect(outages[0]).toMatchObject({
      connectionIds: [mine.connection._id.toString()],
      orders: [],
    });
  });

  it('says nothing of an exchange the person has no bot on', async () => {
    const strategy = await createStrategy();
    const person = await personWithBot('status-other-network@example.com', strategy.id);
    await health('down', { network: 'mainnet' });

    expect(await statusOf(person)).toEqual({ outages: [] });
  });

  it('says nothing to a person with no bot', async () => {
    const person = await registerUser('status-nobot@example.com');
    await health('down');

    expect(await statusOf(person)).toEqual({ outages: [] });
  });

  it('is closed to a visitor and to an address that is not verified', async () => {
    expect((await request(app).get('/api/exchange-status')).status).toBe(401);
    const unverified = await registerUser('status-unverified@example.com', false);
    const res = await request(app).get('/api/exchange-status').set('Cookie', unverified.cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('is only a read', async () => {
    const person = await registerUser('status-post@example.com');
    const res = await request(app)
      .post('/api/exchange-status')
      .set('Cookie', person.cookie)
      .send({});
    expect(res.status).toBe(404);
  });
});
