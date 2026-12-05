import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { ExchangeNetwork, OrderStatus } from '@app/shared';
import { createApp } from '../../app.js';
import { ConnectionModel, OrderModel } from '../../platform/db/models.js';
import { orderContextFixture, seedBot, seedStrategy } from '../../test/engine-fixtures.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
} from '../../test/helpers.js';
import { UserModel } from '../users/user.model.js';

useMemoryMongo();

const env = createTestEnv();
const PASSWORD = 'correct horse battery staple';

const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [],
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
  return { cookie: cookieOf(res), userId: new Types.ObjectId(userId) };
};

let counter = 0;

/** A person signed in, with a bot on the sub-account `uid` of `network`. */
const personWithBot = async (
  uid = `uid-of-person-${String((counter += 1))}`,
  network: ExchangeNetwork = 'testnet',
  email = `numbers-${String((counter += 1))}@example.com`,
) => {
  const person = await registerUser(email);
  const strategy = await seedStrategy();
  const bot = await seedBot({
    userId: person.userId,
    strategyId: strategy._id,
    account: { exchangeUid: uid, network },
  });
  return { ...person, bot };
};

type Person = Awaited<ReturnType<typeof personWithBot>>;

interface OrderSpec {
  readonly side: 'buy' | 'sell';
  readonly status?: OrderStatus;
  readonly quantity?: string;
  readonly quote?: string;
  readonly at?: string;
  readonly coins?: boolean;
  readonly commissions?: { asset: string; amount: string }[];
  readonly network?: ExchangeNetwork;
  readonly uid?: string;
  readonly extra?: Record<string, unknown>;
}

/** An order of the bot written straight to the database, a confirmed one unless the status says otherwise. */
const seedOrder = (person: Person, spec: OrderSpec) => {
  counter += 1;
  const status = spec.status ?? 'filled';
  const confirmed = status === 'filled' || status === 'partially_filled';
  return OrderModel.create({
    ...orderContextFixture({
      strategyId: person.bot.botId,
      accountExchangeUid: spec.uid ?? person.bot.account.exchangeUid,
      network: spec.network ?? person.bot.account.network,
      signalReceivedAt: new Date(spec.at ?? '2026-01-01T10:00:00Z'),
    }),
    signalId: new Types.ObjectId(),
    connectionId: person.bot._id,
    userId: person.userId,
    exchange: 'binance',
    symbol: 'ADAUSDT',
    side: spec.side,
    clientOrderId: `numbers-order-${String(counter)}`,
    status,
    ...(spec.coins === false ? {} : { baseAsset: 'ADA', quoteAsset: 'USDT' }),
    ...(confirmed
      ? {
          executedQuantity: spec.quantity ?? '100',
          executedQuoteQuantity: spec.quote ?? '100',
          ...(spec.commissions !== undefined ? { commissions: spec.commissions } : {}),
        }
      : {}),
    ...spec.extra,
  });
};

const numbersOf = (person: { cookie: string }, id: string) =>
  request(app).get(`/api/bot-numbers/${id}`).set('Cookie', person.cookie);

const NO_COUNTS = {
  confirmedBuys: 0,
  confirmedSells: 0,
  unconfirmed: 0,
  didNotTrade: 0,
  waiting: 0,
};

describe('who may read the numbers of a bot', () => {
  it('refuses a request with no session', async () => {
    const person = await personWithBot();

    expect((await request(app).get(`/api/bot-numbers/${person.bot.id as string}`)).status).toBe(
      401,
    );
    expect((await request(app).get('/api/bot-numbers')).status).toBe(401);
  });

  it('is closed to a person who has not accepted the documents in force - the numbers are read after accepting again', async () => {
    const person = await personWithBot();
    await UserModel.updateOne({ _id: person.userId }, { $unset: { termsVersion: 1 } });

    const one = await numbersOf(person, person.bot.id as string);
    const home = await request(app).get('/api/bot-numbers').set('Cookie', person.cookie);

    expect(one.status).toBe(403);
    expect(one.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
    expect(home.status).toBe(403);
    expect(home.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it("reads another person's bot exactly like one that does not exist, and a malformed id the same", async () => {
    const mine = await personWithBot();
    const theirs = await personWithBot();
    await seedOrder(theirs, { side: 'buy' });

    const other = await numbersOf(mine, theirs.bot.id as string);
    const missing = await numbersOf(mine, new Types.ObjectId().toString());
    const malformed = await numbersOf(mine, 'not-an-id');

    expect(other.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    expect(malformed.body).toEqual(missing.body);
  });

  it('keeps no answer in any cache', async () => {
    const person = await personWithBot();

    expect((await numbersOf(person, person.bot.id as string)).headers['cache-control']).toBe(
      'no-store',
    );
  });
});

describe('GET /api/bot-numbers/:id', () => {
  it('says "not yet" - nulls and empty lists, never zero - for a bot with no orders', async () => {
    const person = await personWithBot();

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      numbers: {
        network: 'testnet',
        balance: null,
        trades: NO_COUNTS,
        results: [],
        openPositions: [],
        beyondRecorded: [],
        commissionsLeftOut: [],
        ordersLeftOut: 0,
      },
    });
  });

  it('gives the open position of a bot that bought and has not sold', async () => {
    const person = await personWithBot();
    await seedOrder(person, { side: 'buy', quantity: '100', quote: '100' });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.results).toEqual([]);
    expect(res.body.numbers.openPositions).toEqual([
      { symbol: 'ADAUSDT', baseAsset: 'ADA', quoteAsset: 'USDT', quantity: '100', cost: '100' },
    ]);
    expect(res.body.numbers.trades).toEqual({ ...NO_COUNTS, confirmedBuys: 1 });
  });

  it('gives the closed result of a buy and a sell, and counts every other order apart', async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'sell',
      quantity: '100',
      quote: '120',
      at: '2026-01-02T10:00:00Z',
    });
    await seedOrder(person, { side: 'buy', status: 'unconfirmed', at: '2026-01-03T10:00:00Z' });
    await seedOrder(person, { side: 'buy', status: 'rejected', at: '2026-01-04T10:00:00Z' });
    await seedOrder(person, { side: 'sell', status: 'skipped', at: '2026-01-05T10:00:00Z' });
    await seedOrder(person, { side: 'buy', status: 'held', at: '2026-01-06T10:00:00Z' });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '20', closedSells: 1 },
    ]);
    expect(res.body.numbers.openPositions).toEqual([]);
    expect(res.body.numbers.trades).toEqual({
      confirmedBuys: 1,
      confirmedSells: 1,
      unconfirmed: 1,
      didNotTrade: 2,
      waiting: 1,
    });
  });

  it('replays in the order of the signals, not of when the orders were made: a sell made first for a later signal still follows its buy', async () => {
    const person = await personWithBot();
    // Made first, but its signal came second.
    await seedOrder(person, {
      side: 'sell',
      quantity: '100',
      quote: '150',
      at: '2026-01-02T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '50', closedSells: 1 },
    ]);
    expect(res.body.numbers.beyondRecorded).toEqual([]);
  });

  it("breaks a tie of the signals' time by the signal's id, as the engine does, not by when the orders were made", async () => {
    const person = await personWithBot();
    // Two signals of the same millisecond; the sell was made first (the smaller `_id`) but its signal is the later one.
    await seedOrder(person, {
      side: 'sell',
      quantity: '100',
      quote: '150',
      at: '2026-01-01T10:00:00Z',
      extra: { signalId: new Types.ObjectId('000000000000000000000002') },
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
      extra: { signalId: new Types.ObjectId('000000000000000000000001') },
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '50', closedSells: 1 },
    ]);
    expect(res.body.numbers.beyondRecorded).toEqual([]);
  });

  it('counts the one commission of an order that an older worker settled, which holds `commission` and no `commissions`', async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      extra: { commission: { asset: 'ADA', amount: '1' } },
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.openPositions[0]).toMatchObject({ quantity: '99', cost: '100' });
    expect(res.body.numbers.commissionsLeftOut).toEqual([]);
  });

  it('leaves out an order whose stored amount cannot be read, and still counts the rest', async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'buy',
      quantity: '1e5',
      quote: '10',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '10',
      quote: '-5',
      at: '2026-01-02T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '1'.repeat(81),
      quote: '10',
      at: '2026-01-03T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '10',
      quote: '10',
      commissions: [{ asset: 'ADA', amount: 'abc' }],
      at: '2026-01-04T10:00:00Z',
    });
    await seedOrder(person, { side: 'buy', quantity: '7', quote: '7', at: '2026-01-05T10:00:00Z' });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.status).toBe(200);
    expect(res.body.numbers.ordersLeftOut).toBe(4);
    expect(res.body.numbers.trades.confirmedBuys).toBe(5);
    expect(res.body.numbers.openPositions[0]).toMatchObject({ quantity: '7', cost: '7' });
  });

  it('keeps an unconfirmed order out of the ledger and counts it apart: `trades.unconfirmed` is the one sign that the numbers after it may be off (ADR-12, known limit 6)', async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, { side: 'sell', status: 'unconfirmed', at: '2026-01-02T10:00:00Z' });
    await seedOrder(person, {
      side: 'buy',
      quantity: '50',
      quote: '100',
      at: '2026-01-03T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.trades).toEqual({ ...NO_COUNTS, confirmedBuys: 2, unconfirmed: 1 });
    // What the confirmed orders alone say: the unconfirmed sell is in no number.
    expect(res.body.numbers.results).toEqual([]);
    expect(res.body.numbers.openPositions[0]).toMatchObject({ quantity: '150', cost: '200' });
  });

  it('counts the commissions: the coin taken by the buy, and one in a coin that is neither, left out', async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
      commissions: [
        { asset: 'ADA', amount: '0.1' },
        { asset: 'BNB', amount: '0.002' },
      ],
    });
    await seedOrder(person, {
      side: 'sell',
      quantity: '99.9',
      quote: '119.88',
      at: '2026-01-02T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '19.88', closedSells: 1 },
    ]);
    expect(res.body.numbers.commissionsLeftOut).toEqual([{ asset: 'BNB', amount: '0.002' }]);
  });

  it('shows coin sold beyond what the bot recorded buying apart, and no result from it', async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'buy',
      quantity: '10',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'sell',
      quantity: '15',
      quote: '180',
      at: '2026-01-02T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.results).toEqual([
      { quoteAsset: 'USDT', closedResult: '20', closedSells: 1 },
    ]);
    expect(res.body.numbers.beyondRecorded).toEqual([{ asset: 'ADA', amount: '5' }]);
  });

  it('counts a confirmed order from before the coins were written as left out, in the trades but not in the result', async () => {
    const person = await personWithBot();
    await seedOrder(person, { side: 'buy', coins: false, at: '2026-01-01T10:00:00Z' });
    await seedOrder(person, {
      side: 'buy',
      quantity: '10',
      quote: '10',
      at: '2026-01-02T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.ordersLeftOut).toBe(1);
    expect(res.body.numbers.trades.confirmedBuys).toBe(2);
    expect(res.body.numbers.openPositions[0]).toMatchObject({ quantity: '10', cost: '10' });
  });

  it("reads the bot's present network only: an order of the other network is in no number", async () => {
    const person = await personWithBot('uid-a', 'testnet');
    await seedOrder(person, {
      side: 'buy',
      quantity: '10',
      quote: '10',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '999',
      quote: '999',
      network: 'mainnet',
      at: '2026-01-02T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.network).toBe('testnet');
    expect(res.body.numbers.trades.confirmedBuys).toBe(1);
    expect(res.body.numbers.openPositions).toEqual([
      expect.objectContaining({ quantity: '10', cost: '10' }),
    ]);
  });

  it('shows the open position of the present sub-account, and keeps the old one for when the bot comes back', async () => {
    const person = await personWithBot('uid-new');
    await seedOrder(person, {
      side: 'buy',
      quantity: '7',
      quote: '70',
      uid: 'uid-old',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '3',
      quote: '30',
      at: '2026-01-02T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.openPositions).toEqual([
      expect.objectContaining({ quantity: '3', cost: '30' }),
    ]);
  });

  it('answers in named fields only: no order, no exchange id, no account id, no secret, no error text', async () => {
    const person = await personWithBot('uid-secret-account');
    await seedOrder(person, {
      side: 'buy',
      quantity: '10',
      quote: '10',
      at: '2026-01-01T10:00:00Z',
      extra: {
        exchangeOrderId: 'EXCHANGE-ORDER-ID-LEAK',
        exchangeResponse: { leak: 'EXCHANGE-REPLY-LEAK' },
        error: 'ERROR-TEXT-LEAK',
        accountLabel: 'LABEL-LEAK',
      },
    });
    await seedOrder(person, {
      side: 'sell',
      quantity: '10',
      quote: '12',
      at: '2026-01-02T10:00:00Z',
    });

    const res = await numbersOf(person, person.bot.id as string);

    const text = JSON.stringify(res.body);
    for (const leak of [
      'EXCHANGE-ORDER-ID-LEAK',
      'EXCHANGE-REPLY-LEAK',
      'ERROR-TEXT-LEAK',
      'LABEL-LEAK',
      'uid-secret-account',
      'numbers-order-',
      'clientOrderId',
      'apiKey',
      'userId',
    ]) {
      expect(text, leak).not.toContain(leak);
    }
    expect(Object.keys(res.body)).toEqual(['numbers']);
    expect(Object.keys(res.body.numbers).sort()).toEqual([
      'balance',
      'beyondRecorded',
      'commissionsLeftOut',
      'network',
      'openPositions',
      'ordersLeftOut',
      'results',
      'trades',
    ]);
    expect(Object.keys(res.body.numbers.trades).sort()).toEqual([
      'confirmedBuys',
      'confirmedSells',
      'didNotTrade',
      'unconfirmed',
      'waiting',
    ]);
    expect(Object.keys(res.body.numbers.results[0]).sort()).toEqual([
      'closedResult',
      'closedSells',
      'quoteAsset',
    ]);
  });
});

describe('GET /api/bot-numbers (the home)', () => {
  it('has no bot and no network for a person who has none', async () => {
    const person = await registerUser('numbers-nobody@example.com');

    const res = await request(app).get('/api/bot-numbers').set('Cookie', person.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ bots: [], totals: { networks: [] } });
  });

  it("lists the person's bots, newest first, and totals each network on its own", async () => {
    const person = await personWithBot('uid-testnet', 'testnet');
    const real = await seedBot({
      userId: person.userId,
      strategyId: (await seedStrategy())._id,
      account: { exchangeUid: 'uid-real', network: 'mainnet' },
    });
    await seedOrder(person, {
      side: 'buy',
      quantity: '100',
      quote: '100',
      at: '2026-01-01T10:00:00Z',
    });
    await seedOrder(person, {
      side: 'sell',
      quantity: '100',
      quote: '120',
      at: '2026-01-02T10:00:00Z',
    });
    await seedOrder(
      { ...person, bot: real },
      { side: 'buy', quantity: '10', quote: '100', at: '2026-01-01T10:00:00Z' },
    );
    await seedOrder(
      { ...person, bot: real },
      { side: 'sell', quantity: '10', quote: '95', at: '2026-01-02T10:00:00Z' },
    );

    const res = await request(app).get('/api/bot-numbers').set('Cookie', person.cookie);

    expect(res.status).toBe(200);
    expect(res.body.bots.map((entry: { connectionId: string }) => entry.connectionId)).toEqual([
      real.id,
      person.bot.id,
    ]);
    expect(res.body.totals.networks).toEqual([
      expect.objectContaining({
        network: 'mainnet',
        bots: 1,
        results: [{ quoteAsset: 'USDT', closedResult: '-5', closedSells: 1 }],
      }),
      expect.objectContaining({
        network: 'testnet',
        bots: 1,
        results: [{ quoteAsset: 'USDT', closedResult: '20', closedSells: 1 }],
      }),
    ]);
  });

  it("leaves another person's bots out", async () => {
    const mine = await personWithBot();
    const theirs = await personWithBot();
    await seedOrder(theirs, { side: 'buy', quantity: '5', quote: '5' });

    const res = await request(app).get('/api/bot-numbers').set('Cookie', mine.cookie);

    expect(res.body.bots).toHaveLength(1);
    expect(res.body.bots[0].connectionId).toBe(mine.bot.id);
    expect(res.body.totals.networks[0].trades.confirmedBuys).toBe(0);
  });
});

describe('the balance of a bot, as the balance reader stored it', () => {
  const READ_AT = new Date('2026-12-05T10:00:00.000Z');

  /** Writes what the reader writes, the way it does: into the bot's `account`. */
  const storeBalance = (person: Person, account: Record<string, unknown>) =>
    ConnectionModel.updateOne(
      { _id: person.bot.id as string },
      {
        $set: Object.fromEntries(Object.entries(account).map(([key, v]) => [`account.${key}`, v])),
      },
    );

  it('is null - never read, not zero - until the reader has read it', async () => {
    const person = await personWithBot();

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.balance).toBeNull();
  });

  it('gives the coin, the free amount and the time of the request, in named fields only', async () => {
    const person = await personWithBot('uid-balance-secret');
    await storeBalance(person, {
      balance: { asset: 'USDT', free: '42.5', readAt: READ_AT },
      balanceDueAt: new Date('2026-12-06T10:00:00.000Z'),
      balanceClaimedAt: READ_AT,
    });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.balance).toEqual({
      asset: 'USDT',
      free: '42.5',
      readAt: '2026-12-05T10:00:00.000Z',
      lastReadFailed: false,
    });
    // The reader's own stamps and the sub-account's id never leave.
    const text = JSON.stringify(res.body);
    for (const leak of [
      'balanceDueAt',
      'balanceClaimedAt',
      'balanceFailedAt',
      'uid-balance-secret',
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it('keeps "0" as a reading: an empty sub-account was read', async () => {
    const person = await personWithBot();
    await storeBalance(person, { balance: { asset: 'USDT', free: '0', readAt: READ_AT } });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.balance.free).toBe('0');
  });

  it('says the last try failed when it came after the reading, and not when a later reading answered it', async () => {
    const person = await personWithBot();
    await storeBalance(person, {
      balance: { asset: 'USDT', free: '5', readAt: READ_AT },
      balanceFailedAt: new Date('2026-12-05T11:00:00.000Z'),
    });
    const failed = await numbersOf(person, person.bot.id as string);

    await storeBalance(person, { balanceFailedAt: new Date('2026-12-05T09:00:00.000Z') });
    const answered = await numbersOf(person, person.bot.id as string);

    expect(failed.body.numbers.balance.lastReadFailed).toBe(true);
    expect(answered.body.numbers.balance.lastReadFailed).toBe(false);
  });

  it('is not shown from a stored value that is not a coin and an amount', async () => {
    const person = await personWithBot();
    await storeBalance(person, { balance: { asset: 'USDT', free: '1e5', readAt: READ_AT } });

    const res = await numbersOf(person, person.bot.id as string);

    expect(res.body.numbers.balance).toBeNull();
  });

  it("is summed on the home for each network and coin, and says how many bots were never read, and never takes another person's", async () => {
    const person = await personWithBot('uid-home-a', 'testnet');
    await storeBalance(person, { balance: { asset: 'USDT', free: '10.5', readAt: READ_AT } });
    await seedBot({
      userId: person.userId,
      strategyId: (await seedStrategy())._id,
      account: {
        exchangeUid: 'uid-home-b',
        network: 'testnet',
        balance: { asset: 'USDT', free: '4.5', readAt: new Date('2026-12-05T08:00:00.000Z') },
      },
    });
    await seedBot({
      userId: person.userId,
      strategyId: (await seedStrategy())._id,
      account: { exchangeUid: 'uid-home-c', network: 'testnet' },
    });
    const stranger = await personWithBot('uid-home-d', 'testnet');
    await storeBalance(stranger, { balance: { asset: 'USDT', free: '9999', readAt: READ_AT } });

    const res = await request(app).get('/api/bot-numbers').set('Cookie', person.cookie);

    expect(res.body.totals.networks).toEqual([
      expect.objectContaining({
        network: 'testnet',
        bots: 3,
        balances: [
          { asset: 'USDT', free: '15', bots: 2, oldestReadAt: '2026-12-05T08:00:00.000Z' },
        ],
        botsWithoutBalance: 1,
      }),
    ]);
  });
});
