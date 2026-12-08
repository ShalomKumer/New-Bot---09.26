import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import type { ExchangeKeyVerifier } from '../../../exchanges/adapter.js';
import { OrderModel, ProposalModel, ExchangeHealthModel } from '../../../platform/db/models.js';
import { orderContextFixture, seedProposal, seedSignal } from '../../../test/engine-fixtures.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  RISK_ACCEPTED,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { ConnectionModel } from '../../connections/connection.model.js';
import { ORDER_VALIDITY_MS, OUTAGE_TRIES } from '../../engine/engine.constants.js';
import { healthOf, probeFailed, reportOutage } from '../../exchange-health/exchange-health.js';
import { UserModel } from '../../users/user.model.js';
import { clientOrderIdFor } from '../client-order-id.js';
import type { SymbolMarket } from '../../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../../test/fake-exchange.js';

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

afterEach(() => {
  vi.restoreAllMocks();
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
let keyCounter = 0;

const createStrategy = async () => {
  const admin = await registerUser(`held-admin-${String((strategyCounter += 1))}@example.com`);
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, env);
  const created = await request(app)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({
      key: `held-bot-${String(strategyCounter)}`,
      name: 'Held bot',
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

/** A person with an automatic bot, started through the API. */
const autoBot = async (email: string, strategyId: string, mode: 'auto' | 'manual' = 'auto') => {
  const { cookie, userId } = await registerUser(email);
  keyCounter += 1;
  const started = await request(app)
    .post('/api/connections')
    .set('Cookie', cookie)
    .send({
      botId: strategyId,
      exchange: 'binance',
      label: 'BTC sub-account',
      subAccountRef: `held-sub-${String(keyCounter)}`,
      apiKey: `a-valid-looking-key-held-${String(keyCounter)}`,
      apiSecret: 'a-valid-looking-secret',
      riskAccepted: RISK_ACCEPTED,
      mode,
    });
  expect(started.status).toBe(201);
  const connection = (await ConnectionModel.findById(started.body.connection.id as string))!;
  return { cookie, userId, connection };
};

type Person = Awaited<ReturnType<typeof autoBot>>;

/** An order of the bot that waits for its owner, for an alert of `minutesAgo` minutes ago. */
const heldOrder = async (
  person: Person,
  strategyId: string,
  minutesAgo = 90,
  extra: Record<string, unknown> = {},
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
    status: 'held',
    heldAt: new Date(Date.now() - 60_000),
    attempts: 1,
    exchangeFailures: 3,
    ...extra,
  });
};

const resume = (cookie: string, id: string, body: Record<string, unknown> = {}) =>
  request(app).post(`/api/held-orders/${id}/resume`).set('Cookie', cookie).send(body);
const dismiss = (cookie: string, id: string) =>
  request(app).post(`/api/held-orders/${id}/dismiss`).set('Cookie', cookie).send({});

const statusOf = async (id: unknown) => (await OrderModel.findById(id).lean())?.status;

/** The testnet's market, failing until it is down. */
const marketDown = async (): Promise<void> => {
  const market = { exchange: 'binance', network: 'testnet' } as const;
  await reportOutage({ market, now: new Date() });
  for (let i = 1; i < OUTAGE_TRIES; i += 1) {
    await probeFailed({ row: (await healthOf(market))!, now: new Date() });
  }
  expect((await healthOf(market))?.state).toBe('down');
};

describe('GET /api/held-orders', () => {
  it('needs a session', async () => {
    expect((await request(app).get('/api/held-orders')).status).toBe(401);
  });

  it('lists the person’s own waiting orders in an allowlist, with no amount and no exchange id', async () => {
    const strategy = await createStrategy();
    const mine = await autoBot('held-mine@example.com', strategy.id);
    const theirs = await autoBot('held-theirs@example.com', strategy.id);
    const wanted = await heldOrder(mine, strategy.id);
    await heldOrder(theirs, strategy.id, 80);

    const res = await request(app).get('/api/held-orders').set('Cookie', mine.cookie);

    expect(res.status).toBe(200);
    expect(res.body.orders).toHaveLength(1);
    expect(Object.keys(res.body.orders[0]).sort()).toEqual([
      'connectionId',
      'exchange',
      'heldAt',
      'id',
      'network',
      'reason',
      'side',
      'signalReceivedAt',
      'symbol',
    ]);
    expect(res.body.orders[0].id).toBe(wanted._id.toString());
    expect(JSON.stringify(res.body)).not.toMatch(/uid-of-|clientOrderId|userId|signalId/);
  });
});

describe('GET /api/held-orders: why an order waits', () => {
  it('says the key when the exchange refused it, and the exchange not answering for every other reason', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-why@example.com', strategy.id);
    const byKey = await heldOrder(person, strategy.id, 90, { heldReason: 'key_rejected' });
    const byOutage = await heldOrder(person, strategy.id, 80, { heldReason: 'too_old' });

    const res = await request(app).get('/api/held-orders').set('Cookie', person.cookie);

    const reasonOf = (id: unknown) =>
      (res.body.orders as { id: string; reason: string }[]).find((o) => o.id === String(id))
        ?.reason;
    expect(reasonOf(byKey._id)).toBe('key_rejected');
    expect(reasonOf(byOutage._id)).toBe('too_old');
  });

  it('reads a row held before the reason was stored as the exchange not answering', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-old-row@example.com', strategy.id);
    const old = await heldOrder(person, strategy.id);
    expect((await OrderModel.findById(old._id).lean())?.heldReason).toBeUndefined();

    const res = await request(app).get('/api/held-orders').set('Cookie', person.cookie);

    expect(res.body.orders[0].reason).toBe('exchange_failures');
  });
});

describe('POST /api/held-orders/:id/resume', () => {
  it('forgets why it waited once it is renewed: a later hold writes its own reason', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-forget@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id, 90, { heldReason: 'too_old' });

    expect((await resume(person.cookie, order._id.toString())).status).toBe(204);

    const after = (await OrderModel.findById(order._id).lean())!;
    expect(after.status).toBe('pending');
    expect(after.heldReason).toBeUndefined();
  });

  it.each([
    ['the bot is still paused for its key', { status: 'paused', pauseReason: 'key_rejected' }],
    [
      'the key was replaced but the owner has not turned the bot on',
      { status: 'paused', pauseReason: 'key_rejected', 'account.isUsable': true },
    ],
  ])(
    'does not renew an order held for the key while %s, and keeps its reason',
    async (_n, change) => {
      const strategy = await createStrategy();
      const person = await autoBot(`held-key-${String(keyCounter)}-y@example.com`, strategy.id);
      const order = await heldOrder(person, strategy.id, 90, { heldReason: 'key_rejected' });
      await ConnectionModel.updateOne({ _id: person.connection._id }, change);

      const res = await resume(person.cookie, order._id.toString());

      expect(res.status).toBe(409);
      const after = (await OrderModel.findById(order._id).lean())!;
      expect(after.status).toBe('held');
      expect(after.heldReason).toBe('key_rejected');
    },
  );

  it('puts the order back to be sent, good for the usual time from now, as the owner’s own decision', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-resume@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);
    const before = Date.now();

    const res = await resume(person.cookie, order._id.toString());

    expect(res.status).toBe(204);
    const after = (await OrderModel.findById(order._id).lean())!;
    expect(after).toMatchObject({ status: 'pending', exchangeFailures: 0, attempts: 1 });
    expect(after.resumedAt!.getTime()).toBeGreaterThanOrEqual(before);
    expect(after.notAfter.getTime()).toBe(after.resumedAt!.getTime() + ORDER_VALIDITY_MS);
    const entry = await waitForAuditEntry({ action: 'order.resume', outcome: 'success' });
    expect(entry.targetId).toBe(order._id.toString());
  });

  it('works once: a second press finds nothing waiting', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-twice@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);

    const both = await Promise.all([
      resume(person.cookie, order._id.toString()),
      resume(person.cookie, order._id.toString()),
    ]);

    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(both.find((r) => r.status === 409)!.body.error.code).toBe('HELD_ORDER_NOT_WAITING');
  });

  it('lets only one of a renewal and a giving-up through', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-race@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);

    const both = await Promise.all([
      resume(person.cookie, order._id.toString()),
      dismiss(person.cookie, order._id.toString()),
    ]);

    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect(['pending', 'skipped']).toContain(await statusOf(order._id));
  });

  it('reads someone else’s order exactly like one that does not exist', async () => {
    const strategy = await createStrategy();
    const owner = await autoBot('held-owner@example.com', strategy.id);
    const other = await autoBot('held-other@example.com', strategy.id);
    const order = await heldOrder(owner, strategy.id);

    const foreign = await resume(other.cookie, order._id.toString());
    const missing = await resume(other.cookie, new Types.ObjectId().toString());
    const nonsense = await resume(other.cookie, 'not-an-id');

    expect([foreign.status, missing.status, nonsense.status]).toEqual([404, 404, 404]);
    expect(foreign.body.error).toEqual(missing.body.error);
    expect(await statusOf(order._id)).toBe('held');
  });

  it.each([
    ['the bot is paused', { status: 'paused' }],
    ['the bot is manual now', { mode: 'manual' }],
    ['the exchange rejected the key', { 'account.isUsable': false }],
  ])('refuses when %s, and changes nothing', async (name, change) => {
    const strategy = await createStrategy();
    const person = await autoBot(`held-${String(keyCounter)}-x@example.com`, strategy.id);
    const order = await heldOrder(person, strategy.id);
    await ConnectionModel.updateOne({ _id: person.connection._id }, change);

    const res = await resume(person.cookie, order._id.toString());

    expect(res.status, name).toBe(409);
    expect(res.body.error.code).toBe('HELD_ORDER_NOT_TRADABLE');
    expect(await statusOf(order._id)).toBe('held');
  });

  it('refuses while the exchange has not answered for a whole series of tries', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-down@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);
    await marketDown();

    const res = await resume(person.cookie, order._id.toString());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_NOT_ANSWERING');
    expect(await statusOf(order._id)).toBe('held');
  });

  it('takes a renewal during a short failure: the order is still being tried', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-retrying@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);
    await reportOutage({ market: { exchange: 'binance', network: 'testnet' }, now: new Date() });

    expect((await resume(person.cookie, order._id.toString())).status).toBe(204);
  });

  it('refuses once a newer alert of the strategy came: the older action no longer applies', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-newer@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);
    await seedSignal(new Types.ObjectId(strategy.id), { action: 'sell', status: 'pending' });

    const res = await resume(person.cookie, order._id.toString());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('HELD_ORDER_SUPERSEDED');
    expect(await statusOf(order._id)).toBe('held');
  });

  it('puts the order back when a newer alert came while the decision was being written', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-late-alert@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id, 90, { heldReason: 'key_rejected' });
    const write = AuditLogModel.create.bind(AuditLogModel) as (...args: unknown[]) => unknown;
    vi.spyOn(AuditLogModel, 'create').mockImplementationOnce((async (...args: unknown[]) => {
      await seedSignal(new Types.ObjectId(strategy.id), { action: 'sell', status: 'pending' });
      return write(...args);
    }) as never);

    const res = await resume(person.cookie, order._id.toString());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('HELD_ORDER_SUPERSEDED');
    const after = (await OrderModel.findById(order._id).lean())!;
    expect(after.status).toBe('held');
    expect(after.resumedAt).toBeUndefined();
    // Back as it was: the reason is not lost on the way (a key-held order must not read as an outage afterwards).
    expect(after.heldReason).toBe('key_rejected');
  });

  it('does not happen when it cannot be written in the security log first', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-log@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('the log is down'));

    const res = await resume(person.cookie, order._id.toString());

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('ORDER_DECISION_NOT_RECORDED');
    expect(await statusOf(order._id)).toBe('held');
  });

  it('refuses a body with anything in it, and one that is not JSON', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-body@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);

    const extra = await resume(person.cookie, order._id.toString(), { price: '1' });
    const notJson = await request(app)
      .post(`/api/held-orders/${order._id.toString()}/resume`)
      .set('Cookie', person.cookie)
      .type('form')
      .send('a=1');

    expect(extra.status).toBe(400);
    expect(notJson.status).toBe(415);
    expect(await statusOf(order._id)).toBe('held');
  });
});

describe('POST /api/held-orders/:id/dismiss', () => {
  it('gives up an order held for a refused key while the bot is still paused for it: the mail promises it', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-dismiss-key@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id, 90, { heldReason: 'key_rejected' });
    await ConnectionModel.updateOne(
      { _id: person.connection._id },
      { status: 'paused', pauseReason: 'key_rejected', 'account.isUsable': false },
    );

    const res = await dismiss(person.cookie, order._id.toString());

    expect(res.status).toBe(204);
    expect(await statusOf(order._id)).toBe('skipped');
  });

  it('gives the order up: nothing is sent, and it is on the record', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-dismiss@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);

    const res = await dismiss(person.cookie, order._id.toString());

    expect(res.status).toBe(204);
    expect(await OrderModel.findById(order._id).lean()).toMatchObject({
      status: 'skipped',
      skipReason: 'dismissed_by_owner',
    });
    await waitForAuditEntry({ action: 'order.dismiss', outcome: 'success' });
  });

  it('is open even while the exchange is down: giving up asks nothing of it', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-dismiss-down@example.com', strategy.id);
    const order = await heldOrder(person, strategy.id);
    await marketDown();

    expect((await dismiss(person.cookie, order._id.toString())).status).toBe(204);
  });
});

describe('approving a proposal while its exchange is down', () => {
  const proposalOf = async (person: Person, strategyId: string) => {
    const signal = await seedSignal(new Types.ObjectId(strategyId), {
      receivedAt: new Date(Date.now() - 60_000),
      status: 'completed',
    });
    return seedProposal(person.connection, signal);
  };
  const approve = (cookie: string, id: string) =>
    request(app).post(`/api/proposals/${id}/approve`).set('Cookie', cookie).send({});

  it('is refused, and the proposal stays waiting', async () => {
    await ExchangeHealthModel.syncIndexes();
    const strategy = await createStrategy();
    const person = await autoBot('held-approve@example.com', strategy.id, 'manual');
    const proposal = await proposalOf(person, strategy.id);
    await marketDown();

    const res = await approve(person.cookie, proposal._id.toString());

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_NOT_ANSWERING');
    expect((await ProposalModel.findById(proposal._id).lean())?.state).toBe('waiting');
    expect(await OrderModel.countDocuments({ connectionId: person.connection._id })).toBe(0);
  });

  it('is taken during a short failure', async () => {
    const strategy = await createStrategy();
    const person = await autoBot('held-approve-short@example.com', strategy.id, 'manual');
    const proposal = await proposalOf(person, strategy.id);
    await reportOutage({ market: { exchange: 'binance', network: 'testnet' }, now: new Date() });

    expect((await approve(person.cookie, proposal._id.toString())).status).toBe(200);
  });
});
