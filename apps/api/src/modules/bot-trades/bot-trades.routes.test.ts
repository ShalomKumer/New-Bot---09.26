import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  BOT_TRADES_PAGE_SIZE,
  orderStatusSchema,
  type BotTradesPage,
  type OrderStatus,
} from '@app/shared';
import { createApp } from '../../app.js';
import { OrderModel } from '../../platform/db/models.js';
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

/** A person signed in, with a bot on the sub-account `uid`. */
const personWithBot = async (uid = `uid-of-person-${String((counter += 1))}`) => {
  const person = await registerUser(`trades-${String((counter += 1))}@example.com`);
  const strategy = await seedStrategy();
  const bot = await seedBot({
    userId: person.userId,
    strategyId: strategy._id,
    account: { exchangeUid: uid, network: 'testnet' },
  });
  return { ...person, strategy, bot };
};

type Person = Awaited<ReturnType<typeof personWithBot>>;

interface OrderSpec {
  readonly side?: 'buy' | 'sell';
  readonly status?: OrderStatus;
  readonly at?: string;
  readonly quantity?: string;
  readonly quote?: string;
  readonly price?: string;
  readonly uid?: string;
  readonly label?: string;
  readonly network?: 'testnet' | 'mainnet';
  readonly bot?: Person['bot'];
  readonly extra?: Record<string, unknown>;
}

const TRADED: readonly OrderStatus[] = ['filled', 'partially_filled'];

/** An order of the bot written straight to the database; a filled one unless the status says otherwise. */
const seedOrder = (person: Person, spec: OrderSpec = {}) => {
  counter += 1;
  const bot = spec.bot ?? person.bot;
  const status = spec.status ?? 'filled';
  return OrderModel.create({
    ...orderContextFixture({
      strategyId: person.strategy._id,
      accountExchangeUid: spec.uid ?? bot.account.exchangeUid,
      accountLabel: spec.label ?? 'BTC sub-account',
      network: spec.network ?? bot.account.network,
      signalReceivedAt: new Date(spec.at ?? '2026-01-01T10:00:00Z'),
    }),
    signalId: new Types.ObjectId(),
    connectionId: bot._id,
    userId: person.userId,
    exchange: 'binance',
    symbol: 'ADAUSDT',
    side: spec.side ?? 'buy',
    clientOrderId: `trades-order-${String(counter)}`,
    status,
    baseAsset: 'ADA',
    quoteAsset: 'USDT',
    ...(TRADED.includes(status)
      ? {
          executedQuantity: spec.quantity ?? '100',
          executedQuoteQuantity: spec.quote ?? '45.5',
          averagePrice: spec.price ?? '0.455',
          completedAt: new Date('2026-01-01T10:00:05Z'),
        }
      : {}),
    ...spec.extra,
  });
};

const tradesOf = (person: { cookie: string }, botId: string, query = '') =>
  request(app).get(`/api/bot-trades/${botId}${query}`).set('Cookie', person.cookie);

const pageOf = async (person: Person, query = ''): Promise<BotTradesPage> => {
  const res = await tradesOf(person, person.bot.id as string, query);
  expect(res.status).toBe(200);
  return res.body as BotTradesPage;
};

describe('who may read the trades of a bot', () => {
  it('refuses a request with no session', async () => {
    const person = await personWithBot();

    expect((await request(app).get(`/api/bot-trades/${person.bot.id as string}`)).status).toBe(401);
  });

  it('is closed to a person who has not accepted the documents in force', async () => {
    const person = await personWithBot();
    await UserModel.updateOne({ _id: person.userId }, { $unset: { termsVersion: 1 } });

    const res = await tradesOf(person, person.bot.id as string);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it("reads another person's bot exactly like one that does not exist, and a malformed id the same", async () => {
    const mine = await personWithBot();
    const theirs = await personWithBot();
    await seedOrder(theirs);

    const other = await tradesOf(mine, theirs.bot.id as string);
    const missing = await tradesOf(mine, new Types.ObjectId().toString());
    const malformed = await tradesOf(mine, 'not-an-id');

    expect(other.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(other.body).toEqual(missing.body);
    expect(malformed.body).toEqual(missing.body);
  });

  it('keeps no answer in any cache', async () => {
    const person = await personWithBot();

    expect((await tradesOf(person, person.bot.id as string)).headers['cache-control']).toBe(
      'no-store',
    );
  });
});

describe('GET /api/bot-trades/:id', () => {
  it('answers an empty list, and no cursor, for a bot that has made no order', async () => {
    const person = await personWithBot();

    expect(await pageOf(person)).toEqual({ trades: [], nextCursor: null });
  });

  it('answers named fields only - nothing the order keeps for the worker, the exchange or a dispute', async () => {
    const person = await personWithBot('UID-OF-THE-SUBACCOUNT');
    await seedOrder(person, {
      extra: {
        error: 'ERROR-TEXT-MARKER',
        exchangeResponse: { raw: 'EXCHANGE-REPLY-MARKER' },
        exchangeOrderId: 'EXCHANGE-ORDER-ID-MARKER',
        commission: { amount: '0.0001', asset: 'BNB' },
        commissions: [{ amount: '0.0001', asset: 'COMMISSION-MARKER' }],
        attempts: 7,
        heldReason: 'key_rejected',
        closedBy: new Types.ObjectId(),
      },
    });

    const res = await tradesOf(person, person.bot.id as string);

    expect(res.status).toBe(200);
    const page = res.body as BotTradesPage;
    expect(Object.keys(page).sort()).toEqual(['nextCursor', 'trades']);
    expect(Object.keys(page.trades[0]!).sort()).toEqual([
      'averagePrice',
      'baseAsset',
      'completedAt',
      'failureKind',
      'id',
      'otherAccountLabel',
      'otherNetwork',
      'quantity',
      'quoteAsset',
      'side',
      'signalAt',
      'skipReason',
      'status',
      'symbol',
      'total',
    ]);
    const text = JSON.stringify(res.body);
    for (const marker of [
      'ERROR-TEXT-MARKER',
      'EXCHANGE-REPLY-MARKER',
      'EXCHANGE-ORDER-ID-MARKER',
      'COMMISSION-MARKER',
      'UID-OF-THE-SUBACCOUNT',
      'clientOrderId',
      'trades-order-',
      'exchangeResponse',
      'key_rejected',
    ]) {
      expect(text, marker).not.toContain(marker);
    }
  });

  it("keeps the exchange's figures as the strings they were written, a quantity under a cent included, and says when the order ended", async () => {
    const person = await personWithBot();
    await seedOrder(person, {
      side: 'sell',
      quantity: '123456789.12345678',
      quote: '0.00001234',
      price: '0.00000000010',
    });

    const [row] = (await pageOf(person)).trades;

    expect(row).toMatchObject({
      side: 'sell',
      status: 'filled',
      symbol: 'ADAUSDT',
      baseAsset: 'ADA',
      quoteAsset: 'USDT',
      quantity: '123456789.12345678',
      total: '0.00001234',
      averagePrice: '0.00000000010',
      signalAt: '2026-01-01T10:00:00.000Z',
      completedAt: '2026-01-01T10:00:05.000Z',
      failureKind: null,
      skipReason: null,
    });
  });

  it('shows a row for an order in every state, and never a figure for one that did not trade', async () => {
    const person = await personWithBot();
    let minute = 0;
    for (const status of orderStatusSchema.options) {
      minute += 1;
      await seedOrder(person, {
        status,
        at: `2026-01-01T10:${String(minute).padStart(2, '0')}:00Z`,
        // A closed-with-nothing order stores a quantity of "0": the list never shows it, nor any figure of an order that did not trade.
        extra: TRADED.includes(status)
          ? {}
          : {
              executedQuantity: '0',
              executedQuoteQuantity: '0',
              averagePrice: '9',
              ...(status === 'failed' ? { failureKind: 'insufficient_balance' } : {}),
              ...(status === 'rejected' ? { failureKind: 'unknown' } : {}),
              ...(status === 'skipped' ? { skipReason: 'stale' } : {}),
            },
      });
    }

    const trades = (await pageOf(person)).trades;

    expect(trades.map((row) => row.status).sort()).toEqual([...orderStatusSchema.options].sort());
    for (const row of trades) {
      if (TRADED.includes(row.status)) {
        expect(row.quantity, row.status).toBe('100');
        continue;
      }
      expect([row.quantity, row.total, row.averagePrice], row.status).toEqual([null, null, null]);
    }
    expect(trades.find((row) => row.status === 'failed')?.failureKind).toBe('insufficient_balance');
    expect(trades.find((row) => row.status === 'skipped')?.skipReason).toBe('stale');
    expect(trades.find((row) => row.status === 'pending')?.completedAt).toBeNull();
  });

  it('says "not recorded" - null, never a coin guessed from the symbol - for an order from before the coins were written', async () => {
    const person = await personWithBot();
    await seedOrder(person, { extra: { baseAsset: undefined, quoteAsset: undefined } });

    const [row] = (await pageOf(person)).trades;

    expect(row).toMatchObject({ baseAsset: null, quoteAsset: null, quantity: '100' });
  });

  it('names the sub-account of an order made for another one than the bot is on now, and none for the rest', async () => {
    const person = await personWithBot('uid-now');
    await seedOrder(person, { at: '2026-01-02T10:00:00Z', uid: 'uid-now' });
    await seedOrder(person, { at: '2026-01-01T10:00:00Z', uid: 'uid-before', label: 'ADA old' });

    const trades = (await pageOf(person)).trades;

    expect(trades.map((row) => row.otherAccountLabel)).toEqual([null, 'ADA old']);
  });

  it('says which market an order was made on when it is not the one the bot is on now, and nothing for the rest', async () => {
    const person = await personWithBot();
    await seedOrder(person, { at: '2026-01-02T10:00:00Z' });
    await seedOrder(person, { at: '2026-01-01T10:00:00Z', network: 'mainnet' });

    const trades = (await pageOf(person)).trades;

    expect(trades.map((row) => row.otherNetwork)).toEqual([null, 'mainnet']);
  });

  it("lists this bot's orders and no other bot's, even of the same person", async () => {
    const person = await personWithBot();
    const strategy = await seedStrategy();
    const second = await seedBot({
      userId: person.userId,
      strategyId: strategy._id,
      account: { exchangeUid: 'uid-second', network: 'testnet' },
    });
    await seedOrder(person, { at: '2026-01-01T10:00:00Z' });
    await seedOrder(person, { at: '2026-01-02T10:00:00Z', bot: second, side: 'sell' });

    const first = (await pageOf(person)).trades;
    const other = (await tradesOf(person, second.id as string)).body as BotTradesPage;

    expect(first.map((row) => row.side)).toEqual(['buy']);
    expect(other.trades.map((row) => row.side)).toEqual(['sell']);
  });
});

describe('the order and the pages of the list', () => {
  it('reads the newest signal first, and orders of one moment by their ids, newest first', async () => {
    const person = await personWithBot();
    const oldest = await seedOrder(person, { at: '2026-01-01T10:00:00Z' });
    const sameA = await seedOrder(person, { at: '2026-01-02T10:00:00Z' });
    const sameB = await seedOrder(person, { at: '2026-01-02T10:00:00Z' });
    const newest = await seedOrder(person, { at: '2026-01-03T10:00:00Z' });

    const ids = (await pageOf(person)).trades.map((row) => row.id);

    expect(ids).toEqual([newest, sameB, sameA, oldest].map((order) => order.id as string));
  });

  it('pages by a cursor, with no order twice or lost, and the last page has none', async () => {
    const person = await personWithBot();
    const total = BOT_TRADES_PAGE_SIZE + 5;
    for (let index = 0; index < total; index += 1) {
      await seedOrder(person, { at: new Date(Date.UTC(2026, 0, 1, 10, index)).toISOString() });
    }

    const first = await pageOf(person);
    expect(first.trades).toHaveLength(BOT_TRADES_PAGE_SIZE);
    expect(first.nextCursor).toMatch(/^\d+_[0-9a-f]{24}$/);

    const second = await pageOf(person, `?cursor=${first.nextCursor!}`);
    expect(second.trades).toHaveLength(5);
    expect(second.nextCursor).toBeNull();

    const ids = [...first.trades, ...second.trades].map((row) => row.id);
    expect(new Set(ids).size).toBe(total);
    const moments = [...first.trades, ...second.trades].map((row) => row.signalAt);
    expect(moments).toEqual([...moments].sort().reverse());
  });

  it('keeps every order when a whole page shares one moment, across the cut between two pages', async () => {
    const person = await personWithBot();
    const total = BOT_TRADES_PAGE_SIZE + 7;
    for (let index = 0; index < total; index += 1) {
      await seedOrder(person, { at: '2026-01-01T10:00:00Z' });
    }

    const first = await pageOf(person);
    const second = await pageOf(person, `?cursor=${first.nextCursor!}`);

    const ids = [...first.trades, ...second.trades].map((row) => row.id);
    expect(ids).toHaveLength(total);
    expect(new Set(ids).size).toBe(total);
  });

  it('has no next page for exactly one full page', async () => {
    const person = await personWithBot();
    for (let index = 0; index < BOT_TRADES_PAGE_SIZE; index += 1) {
      await seedOrder(person, { at: new Date(Date.UTC(2026, 0, 1, 10, index)).toISOString() });
    }

    const page = await pageOf(person);

    expect(page.trades).toHaveLength(BOT_TRADES_PAGE_SIZE);
    expect(page.nextCursor).toBeNull();
  });

  it("never reads another person's orders by a cursor made from theirs", async () => {
    const mine = await personWithBot();
    const theirs = await personWithBot();
    await seedOrder(mine, { at: '2026-01-01T10:00:00Z' });
    const foreign = await seedOrder(theirs, { at: '2026-01-05T10:00:00Z' });
    const cursor = `${String(foreign.signalReceivedAt.getTime() + 60_000)}_${foreign.id as string}`;

    const page = await pageOf(mine, `?cursor=${cursor}`);

    expect(page.trades).toHaveLength(1);
    expect(page.trades.every((row) => row.id !== (foreign.id as string))).toBe(true);
  });

  it('refuses a cursor that is not one, a parameter given twice, an operator object and any other parameter', async () => {
    const person = await personWithBot();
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
      const res = await tradesOf(person, person.bot.id as string, query);
      expect(res.status, query).toBe(400);
    }
    expect((await tradesOf(person, person.bot.id as string, `?cursor=${good}`)).status).toBe(200);
  });
});
