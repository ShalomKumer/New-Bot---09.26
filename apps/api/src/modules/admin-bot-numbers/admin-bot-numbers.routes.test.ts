import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { ConnectionModel, OrderModel } from '../../platform/db/models.js';
import { orderContextFixture, seedBot, seedStrategy } from '../../test/engine-fixtures.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [],
});

const PASSWORD = 'correct horse battery staple';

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

/** An admin the way the product leaves one: promoted in the database, two-factor on. */
const registerAdmin = async (email = 'numbers-admin@example.com') => {
  const { cookie, userId } = await registerUser(email);
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(userId, env);
  return { cookie, userId };
};

let counter = 0;

/** A person with one bot that bought 100 ADA for 100 and sold it for 120, and an order carrying every kind of secret. */
const personWithNumbers = async (email: string) => {
  const person = await registerUser(email);
  const strategy = await seedStrategy();
  counter += 1;
  const bot = await seedBot({
    userId: new Types.ObjectId(person.userId),
    strategyId: strategy._id,
    account: { exchangeUid: `uid-of-operator-test-${String(counter)}`, network: 'testnet' },
  });
  const order = (side: 'buy' | 'sell', quote: string, at: string, extra: object = {}) => {
    counter += 1;
    return OrderModel.create({
      ...orderContextFixture({
        strategyId: strategy._id,
        accountExchangeUid: bot.account.exchangeUid,
        network: 'testnet',
        signalReceivedAt: new Date(at),
      }),
      signalId: new Types.ObjectId(),
      connectionId: bot._id,
      userId: bot.userId,
      exchange: 'binance',
      symbol: 'ADAUSDT',
      side,
      clientOrderId: `operator-order-${String(counter)}`,
      status: 'filled',
      baseAsset: 'ADA',
      quoteAsset: 'USDT',
      executedQuantity: '100',
      executedQuoteQuantity: quote,
      ...extra,
    });
  };
  await order('buy', '100', '2026-01-01T10:00:00Z', {
    exchangeOrderId: 'EXCHANGE-ORDER-ID-LEAK',
    exchangeResponse: { leak: 'EXCHANGE-REPLY-LEAK' },
    error: 'ERROR-TEXT-LEAK',
    accountLabel: 'LABEL-LEAK',
  });
  await order('sell', '120', '2026-01-02T10:00:00Z');
  return { ...person, bot };
};

const look = (cookie: string, id: string) =>
  request(app).get(`/api/admin/bot-numbers/${id}`).set('Cookie', cookie);

describe("who may read the numbers of a person's bots", () => {
  it('refuses a request with no session', async () => {
    expect((await request(app).get('/api/admin/bot-numbers/507f1f77bcf86cd799439011')).status).toBe(
      401,
    );
  });

  it('refuses a signed-in person who is not an admin - and writes no look', async () => {
    const { cookie, userId } = await registerUser('plain-numbers@example.com');

    expect((await look(cookie, userId)).status).toBe(403);
    expect(await AuditLogModel.countDocuments({ action: 'admin.bot_numbers' })).toBe(0);
  });

  it('refuses an admin who has not turned two-factor on', async () => {
    const { cookie, userId } = await registerUser('nofactor-numbers@example.com');
    await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });

    const res = await look(cookie, userId);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('is closed to an admin who has not accepted the documents in force', async () => {
    const { cookie, userId } = await registerAdmin('unaccepted-numbers@example.com');
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1 } });

    const res = await look(cookie, userId);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });
});

describe('GET /api/admin/bot-numbers/:id', () => {
  it('gives the operator exactly the numbers the person sees, and keeps no answer in any cache', async () => {
    const admin = await registerAdmin();
    const person = await personWithNumbers('person-numbers-1@example.com');

    const res = await look(admin.cookie, person.userId);
    const theirs = await request(app).get('/api/bot-numbers').set('Cookie', person.cookie);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual(theirs.body);
    expect(res.body.totals.networks).toEqual([
      expect.objectContaining({
        network: 'testnet',
        bots: 1,
        results: [{ quoteAsset: 'USDT', closedResult: '20', closedSells: 1 }],
      }),
    ]);
  });

  it('answers in named fields only: every secret of the order, the account and the person is kept out, and every key is pinned', async () => {
    const admin = await registerAdmin('numbers-admin-2@example.com');
    const person = await personWithNumbers('person-numbers-2@example.com');

    const res = await look(admin.cookie, person.userId);

    const text = JSON.stringify(res.body);
    for (const leak of [
      'EXCHANGE-ORDER-ID-LEAK',
      'EXCHANGE-REPLY-LEAK',
      'ERROR-TEXT-LEAK',
      'LABEL-LEAK',
      'uid-of-operator-test',
      'operator-order-',
      'person-numbers-2@example.com',
      'TEST-API-KEY',
      'TEST-API-SECRET',
      'apiKey',
      'userId',
    ]) {
      expect(text, leak).not.toContain(leak);
    }
    expect(Object.keys(res.body).sort()).toEqual(['bots', 'totals']);
    expect(Object.keys(res.body.bots[0]).sort()).toEqual(['connectionId', 'numbers']);
    expect(Object.keys(res.body.bots[0].numbers).sort()).toEqual([
      'balance',
      'beyondRecorded',
      'commissionsLeftOut',
      'network',
      'openPositions',
      'ordersLeftOut',
      'results',
      'trades',
    ]);
    expect(Object.keys(res.body.totals)).toEqual(['networks']);
    expect(Object.keys(res.body.totals.networks[0]).sort()).toEqual([
      'balances',
      'beyondRecorded',
      'bots',
      'botsWithoutBalance',
      'commissionsLeftOut',
      'network',
      'ordersLeftOut',
      'results',
      'trades',
    ]);
  });

  it("shows the operator the same balance reading the person sees, with its time, and none of the reader's stamps", async () => {
    const admin = await registerAdmin('numbers-admin-balance@example.com');
    const person = await personWithNumbers('person-numbers-balance@example.com');
    await ConnectionModel.updateOne(
      { _id: person.bot._id },
      {
        $set: {
          'account.balance': {
            asset: 'USDT',
            free: '31.5',
            readAt: new Date('2026-12-05T10:00:00.000Z'),
          },
          'account.balanceDueAt': new Date('2026-12-06T10:00:00.000Z'),
          'account.balanceClaimedAt': new Date('2026-12-05T10:00:00.000Z'),
        },
      },
    );

    const res = await look(admin.cookie, person.userId);

    expect(res.status).toBe(200);
    const reading = {
      asset: 'USDT',
      free: '31.5',
      readAt: '2026-12-05T10:00:00.000Z',
      lastReadFailed: false,
    };
    expect(res.body.bots[0].numbers.balance).toEqual(reading);
    expect(res.body.totals.networks[0].balances).toEqual([
      { asset: 'USDT', free: '31.5', bots: 1, oldestReadAt: '2026-12-05T10:00:00.000Z' },
    ]);
    const text = JSON.stringify(res.body);
    for (const leak of ['balanceDueAt', 'balanceClaimedAt', 'balanceFailedAt']) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it('writes the look under the admin BEFORE it answers, with the person as its subject and nothing else', async () => {
    const admin = await registerAdmin('numbers-admin-3@example.com');
    const person = await personWithNumbers('person-numbers-3@example.com');

    expect((await look(admin.cookie, person.userId)).status).toBe(200);

    const entry = await waitForAuditEntry({
      action: 'admin.bot_numbers',
      actorUserId: admin.userId,
    });
    expect(entry).toMatchObject({
      outcome: 'success',
      targetType: 'user',
      targetId: person.userId,
    });
    expect(entry.metadata ?? {}).toEqual({});
  });

  it('records a miss as a failure and answers 404: a person that does not exist, an id of the wrong shape, an id that is not even hex', async () => {
    const admin = await registerAdmin('numbers-admin-4@example.com');

    const unknown = await look(admin.cookie, '507f1f77bcf86cd799439011');
    const malformed = await look(admin.cookie, 'not-an-id');

    expect(unknown.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(unknown.body).toEqual(malformed.body);
    const entries = await AuditLogModel.find({
      action: 'admin.bot_numbers',
      actorUserId: admin.userId,
    })
      .sort({ createdAt: 1 })
      .lean();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      outcome: 'failure',
      targetId: '507f1f77bcf86cd799439011',
      metadata: { reason: 'not_found' },
    });
    // Whatever was typed in the URL is never written down.
    expect(entries[1]?.targetId).toBeUndefined();
    expect(JSON.stringify(entries[1])).not.toContain('not-an-id');
  });

  it('answers nothing - not a person, not a miss - when the look cannot be written down', async () => {
    const admin = await registerAdmin('numbers-admin-5@example.com');
    const person = await personWithNumbers('person-numbers-5@example.com');
    const original = AuditLogModel.create.bind(AuditLogModel);
    const refuseAdminLooks = vi
      .spyOn(AuditLogModel, 'create')
      .mockImplementation(((doc: { action?: string }) =>
        doc.action?.startsWith('admin.') === true
          ? Promise.reject(new Error('the log is down'))
          : original(doc as never)) as never);

    try {
      const res = await look(admin.cookie, person.userId);
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain('closedResult');
      expect((await look(admin.cookie, '507f1f77bcf86cd799439011')).status).toBe(500);
    } finally {
      refuseAdminLooks.mockRestore();
    }
  });

  it('has no bot and no network for a person who has none, and still records the look', async () => {
    const admin = await registerAdmin('numbers-admin-6@example.com');
    const nobody = await registerUser('person-numbers-6@example.com');

    const res = await look(admin.cookie, nobody.userId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bots: [], totals: { networks: [] } });
    expect(
      await AuditLogModel.countDocuments({
        action: 'admin.bot_numbers',
        actorUserId: admin.userId,
      }),
    ).toBe(1);
  });
});
