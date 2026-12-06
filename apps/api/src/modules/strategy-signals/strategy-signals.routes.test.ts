import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { STRATEGY_SIGNALS_PAGE_SIZE, type StrategySignalsPage } from '@app/shared';
import { createApp } from '../../app.js';
import { seedSignal, seedStrategy } from '../../test/engine-fixtures.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
} from '../../test/helpers.js';
import { BotModel } from '../bots/bot.model.js';
import { SignalModel } from '../signals/signal.model.js';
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
const registerAdmin = async (email = 'signals-admin@example.com') => {
  const person = await registerUser(email);
  await UserModel.updateOne({ _id: person.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(person.userId, env);
  return person;
};

const historyOf = (
  person: { readonly cookie: string },
  strategyId: Types.ObjectId | string,
  query = '',
  admin = false,
) =>
  request(app)
    .get(`/api/${admin ? 'admin/' : ''}bots/${String(strategyId)}/signals${query}`)
    .set('Cookie', person.cookie);

const at = (minutesAgo: number): Date =>
  new Date(Date.UTC(2026, 11, 1, 12, 0) - minutesAgo * 60_000);

describe('GET /api/bots/:id/signals', () => {
  it('answers named fields only - nothing of what a signal keeps for the worker or for a dispute', async () => {
    const person = await registerUser('allowlist@example.com');
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, {
      action: 'sell',
      receivedAt: at(1),
      price: '0.00001234',
      symbol: 'SHIBUSDT',
      rawPayload: { secret: 'TOP-SECRET-ALERT-KEY', note: 'RAW-PAYLOAD-MARKER' },
      error: 'ERROR-TEXT-MARKER',
      lockedBy: 'WORKER-NAME-MARKER',
      lockedAt: at(1),
      attempts: 3,
      status: 'failed',
      processedAt: at(1),
      nextClaimAt: at(1),
    });

    const res = await historyOf(person, strategy._id);

    expect(res.status).toBe(200);
    const page = res.body as StrategySignalsPage;
    expect(Object.keys(page).sort()).toEqual(['nextCursor', 'signals', 'summary']);
    expect(page.signals).toHaveLength(1);
    expect(Object.keys(page.signals[0]!).sort()).toEqual([
      'action',
      'id',
      'price',
      'receivedAt',
      'symbol',
    ]);
    expect(Object.keys(page.summary!).sort()).toEqual(['buys', 'lastAt', 'sells', 'total']);
    expect(page.signals[0]).toMatchObject({
      action: 'sell',
      price: '0.00001234',
      symbol: 'SHIBUSDT',
      receivedAt: at(1).toISOString(),
    });
    const text = JSON.stringify(res.body);
    for (const marker of [
      'TOP-SECRET-ALERT-KEY',
      'RAW-PAYLOAD-MARKER',
      'ERROR-TEXT-MARKER',
      'WORKER-NAME-MARKER',
      'dedupeKey',
      'rawPayload',
    ]) {
      expect(text).not.toContain(marker);
    }
  });

  it('keeps the price as the string it was written, a price under a cent included', async () => {
    const person = await registerUser('price@example.com');
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, { receivedAt: at(1), price: '0.00001234' });
    await seedSignal(strategy._id, { receivedAt: at(2), price: '45000.50' });

    const page = (await historyOf(person, strategy._id)).body as StrategySignalsPage;

    expect(page.signals.map((row) => row.price)).toEqual(['0.00001234', '45000.50']);
  });

  it("counts every signal of the strategy - buys, sells and the moment of the last - and no other strategy's", async () => {
    const person = await registerUser('counters@example.com');
    const strategy = await seedStrategy();
    const other = await seedStrategy();
    await seedSignal(strategy._id, { action: 'buy', receivedAt: at(30) });
    await seedSignal(strategy._id, { action: 'sell', receivedAt: at(20) });
    await seedSignal(strategy._id, { action: 'buy', receivedAt: at(10) });
    // A signal whose fan-out failed for somebody was still sent by the strategy.
    await seedSignal(strategy._id, { action: 'sell', receivedAt: at(5), status: 'failed' });
    await seedSignal(other._id, { action: 'buy', receivedAt: at(1) });

    const page = (await historyOf(person, strategy._id)).body as StrategySignalsPage;

    expect(page.summary).toEqual({
      total: 4,
      buys: 2,
      sells: 2,
      lastAt: at(5).toISOString(),
    });
    expect(page.signals.map((row) => row.action)).toEqual(['sell', 'buy', 'sell', 'buy']);
  });

  it('says 0 and no moment for a strategy that has sent nothing, and 0 buys beside sells', async () => {
    const person = await registerUser('empty@example.com');
    const quiet = await seedStrategy();
    const sellsOnly = await seedStrategy();
    await seedSignal(sellsOnly._id, { action: 'sell', receivedAt: at(2) });
    await seedSignal(sellsOnly._id, { action: 'sell', receivedAt: at(1) });

    const none = (await historyOf(person, quiet._id)).body as StrategySignalsPage;
    const sells = (await historyOf(person, sellsOnly._id)).body as StrategySignalsPage;

    expect(none).toEqual({
      signals: [],
      nextCursor: null,
      summary: { total: 0, buys: 0, sells: 0, lastAt: null },
    });
    expect(sells.summary).toMatchObject({ total: 2, buys: 0, sells: 2 });
  });

  it('pages newest first, by a cursor, with the counters on the first page only and no signal twice or lost', async () => {
    const person = await registerUser('paging@example.com');
    const strategy = await seedStrategy();
    const total = STRATEGY_SIGNALS_PAGE_SIZE + 5;
    for (let index = 0; index < total; index += 1) {
      await seedSignal(strategy._id, {
        action: index % 2 === 0 ? 'buy' : 'sell',
        receivedAt: at(total - index),
      });
    }

    const first = (await historyOf(person, strategy._id)).body as StrategySignalsPage;
    expect(first.signals).toHaveLength(STRATEGY_SIGNALS_PAGE_SIZE);
    expect(first.summary?.total).toBe(total);
    expect(first.nextCursor).toMatch(/^\d+_[0-9a-f]{24}$/);

    const second = (await historyOf(person, strategy._id, `?cursor=${first.nextCursor!}`))
      .body as StrategySignalsPage;
    expect(second.signals).toHaveLength(5);
    expect(second.nextCursor).toBeNull();
    expect(second.summary).toBeNull();

    const ids = [...first.signals, ...second.signals].map((row) => row.id);
    expect(new Set(ids).size).toBe(total);
    const times = [...first.signals, ...second.signals].map((row) => row.receivedAt);
    expect(times).toEqual([...times].sort().reverse());
  });

  it('does not lose or repeat a signal when several share one moment across the edge of a page', async () => {
    const person = await registerUser('ties@example.com');
    const strategy = await seedStrategy();
    const total = STRATEGY_SIGNALS_PAGE_SIZE + 2;
    for (let index = 0; index < total; index += 1) {
      await seedSignal(strategy._id, { receivedAt: at(3) });
    }

    const first = (await historyOf(person, strategy._id)).body as StrategySignalsPage;
    const second = (await historyOf(person, strategy._id, `?cursor=${first.nextCursor!}`))
      .body as StrategySignalsPage;

    const ids = [...first.signals, ...second.signals].map((row) => row.id);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
  });

  it('is exactly a full page with no next page when the signals fill one page and no more', async () => {
    const person = await registerUser('exact@example.com');
    const strategy = await seedStrategy();
    for (let index = 0; index < STRATEGY_SIGNALS_PAGE_SIZE; index += 1) {
      await seedSignal(strategy._id, { receivedAt: at(index + 1) });
    }

    const page = (await historyOf(person, strategy._id)).body as StrategySignalsPage;

    expect(page.signals).toHaveLength(STRATEGY_SIGNALS_PAGE_SIZE);
    expect(page.nextCursor).toBeNull();
  });

  it('gives each row the pair the strategy had when the alert came, even after the operator changed it', async () => {
    const person = await registerUser('pair@example.com');
    const strategy = await seedStrategy({ symbol: 'ETHUSDT' });
    await seedSignal(strategy._id, { receivedAt: at(2), symbol: 'BTCUSDT' });
    await seedSignal(strategy._id, { receivedAt: at(1), symbol: 'ETHUSDT' });

    const page = (await historyOf(person, strategy._id)).body as StrategySignalsPage;

    expect(page.signals.map((row) => row.symbol)).toEqual(['ETHUSDT', 'BTCUSDT']);
  });

  it('answers a strategy that is not in the catalog exactly like one that does not exist', async () => {
    const person = await registerUser('hidden@example.com');
    const active = await seedStrategy();
    await seedSignal(active._id, { receivedAt: at(1) });
    const hidden: Types.ObjectId[] = [];
    for (const status of ['draft', 'paused', 'retired'] as const) {
      const strategy = await seedStrategy({ status });
      await seedSignal(strategy._id, { receivedAt: at(1) });
      hidden.push(strategy._id);
    }
    const missing = new Types.ObjectId();

    const missingRes = await historyOf(person, missing);
    expect(missingRes.status).toBe(404);
    for (const id of [...hidden, 'not-an-id', '123']) {
      const res = await historyOf(person, id);
      expect(res.status).toBe(404);
      expect(res.body).toEqual(missingRes.body);
    }
    expect((await historyOf(person, active._id)).status).toBe(200);
  });

  it('refuses a cursor that is not one, a parameter given twice, an operator object and any other parameter', async () => {
    const person = await registerUser('query@example.com');
    const strategy = await seedStrategy();
    const good = `${String(Date.now())}_${new Types.ObjectId().toHexString()}`;

    for (const query of [
      '?cursor=garbage',
      '?cursor=1_2',
      `?cursor=${good}&cursor=${good}`,
      '?cursor[$ne]=x',
      '?cursor[$gt]=',
      `?cursor=${good}&limit=500`,
      '?limit=5',
    ]) {
      const res = await historyOf(person, strategy._id, query);
      expect(res.status, query).toBe(400);
    }
    expect((await historyOf(person, strategy._id, `?cursor=${good}`)).status).toBe(200);
  });

  it('is closed to a visitor and to a person who has not accepted the documents in force', async () => {
    const person = await registerUser('closed@example.com');
    const strategy = await seedStrategy();

    expect((await request(app).get(`/api/bots/${String(strategy._id)}/signals`)).status).toBe(401);

    await UserModel.updateOne({ _id: person.userId }, { $unset: { termsVersion: 1 } });
    const res = await historyOf(person, strategy._id);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('is never kept by a cache', async () => {
    const person = await registerUser('cache@example.com');
    const strategy = await seedStrategy();

    const res = await historyOf(person, strategy._id);

    expect(res.headers['cache-control']).toContain('no-store');
  });
});

describe('GET /api/admin/bots/:id/signals', () => {
  it('shows the operator the history of a strategy in any state', async () => {
    const admin = await registerAdmin();
    for (const status of ['draft', 'active', 'paused', 'retired'] as const) {
      const strategy = await seedStrategy({ status });
      await seedSignal(strategy._id, { receivedAt: at(1) });

      const res = await historyOf(admin, strategy._id, '', true);

      expect(res.status, status).toBe(200);
      expect((res.body as StrategySignalsPage).signals).toHaveLength(1);
    }
  });

  it('answers the operator the same named fields, and a missing strategy with a 404', async () => {
    const admin = await registerAdmin('signals-admin-fields@example.com');
    const strategy = await seedStrategy();
    await seedSignal(strategy._id, {
      receivedAt: at(1),
      rawPayload: { secret: 'ADMIN-SECRET-MARKER' },
    });

    const res = await historyOf(admin, strategy._id, '', true);
    const missing = await historyOf(admin, new Types.ObjectId(), '', true);

    expect(Object.keys((res.body as StrategySignalsPage).signals[0]!).sort()).toEqual([
      'action',
      'id',
      'price',
      'receivedAt',
      'symbol',
    ]);
    expect(JSON.stringify(res.body)).not.toContain('ADMIN-SECRET-MARKER');
    expect(missing.status).toBe(404);
  });

  it('is closed to a person who is not an operator, to an operator without two-factor and to a visitor', async () => {
    const person = await registerUser('not-admin@example.com');
    const strategy = await seedStrategy();
    const noTwoFactor = await registerUser('admin-no-2fa@example.com');
    await UserModel.updateOne({ _id: noTwoFactor.userId }, { $set: { role: 'admin' } });

    expect((await historyOf(person, strategy._id, '', true)).status).toBe(403);
    expect((await historyOf(noTwoFactor, strategy._id, '', true)).status).toBe(403);
    expect((await request(app).get(`/api/admin/bots/${String(strategy._id)}/signals`)).status).toBe(
      401,
    );
  });

  it('refuses a bad cursor like the person route does', async () => {
    const admin = await registerAdmin('signals-admin-cursor@example.com');
    const strategy = await seedStrategy();

    expect((await historyOf(admin, strategy._id, '?cursor=garbage', true)).status).toBe(400);
  });
});

describe('the signal model', () => {
  it('has the index the history reads by, and it is not unique', async () => {
    await SignalModel.init();
    await BotModel.init();
    const indexes = await SignalModel.listIndexes();

    const history = indexes.find(
      (index) =>
        JSON.stringify(index.key) === JSON.stringify({ botId: 1, receivedAt: -1, _id: -1 }),
    );
    expect(history).toBeDefined();
    expect(history?.unique).not.toBe(true);
  });
});
