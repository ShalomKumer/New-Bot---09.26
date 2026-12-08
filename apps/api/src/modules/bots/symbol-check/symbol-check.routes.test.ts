import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { createFakeExchange, BTCUSDT_RULES } from '../../../test/fake-exchange.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { BotModel } from '../bot.model.js';
import type { SymbolMarket } from './symbol-check.js';

useMemoryMongo();

const env = createTestEnv();
const logger = createTestLogger(env);
const exchange = createFakeExchange();

/** Every pair the site asked the exchange about, in order. */
const askedPairs: string[] = [];

const market = {
  ...exchange.adapter,
  getSymbolRules: (symbol: string) => {
    askedPairs.push(symbol);
    return exchange.adapter.getSymbolRules(symbol);
  },
} satisfies SymbolMarket;

const app = createApp({
  env,
  logger,
  isDatabaseConnected: () => true,
  exchangeAdapters: [market],
});

/** The same site with no exchange switched on. */
const appWithNoMarket = createApp({ env, logger, isDatabaseConnected: () => true });

beforeEach(() => {
  exchange.rules = BTCUSDT_RULES;
  exchange.failFacts = false;
  askedPairs.length = 0;
});

const registerAdmin = async (): Promise<string> => {
  const res = await request(app).post('/api/auth/register').send({
    email: 'admin@example.com',
    password: 'correct horse battery staple',
    displayName: 'Admin',
    legal: ACCEPTED_LEGAL,
  });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true, role: 'admin' } });
  await enableTwoFactorFor(userId, env);
  const raw = res.headers['set-cookie'] as unknown as string[];
  return raw.map((cookie) => cookie.split(';')[0]!).join('; ');
};

const create = (cookie: string, overrides: Record<string, unknown> = {}, on = app) =>
  request(on)
    .post('/api/admin/bots')
    .set('Cookie', cookie)
    .send({ key: 'doge-5m', name: 'DOGE 5m', symbol: 'BTCUSDT', timeframe: '5m', ...overrides });

/** A saved strategy, with the record of what was asked cleared: a test then sees only its own questions. */
const savedStrategy = async (cookie: string): Promise<string> => {
  const res = await create(cookie);
  expect(res.status).toBe(201);
  askedPairs.length = 0;
  return res.body.bot.id as string;
};

const edit = (cookie: string, id: string, body: Record<string, unknown>) =>
  request(app).patch(`/api/admin/bots/${id}`).set('Cookie', cookie).send(body);

const setStatus = (cookie: string, id: string, status: string) =>
  request(app).patch(`/api/admin/bots/${id}/status`).set('Cookie', cookie).send({ status });

const storedOf = async (id: string) => (await BotModel.findById(id).lean())!;

describe('a new strategy', () => {
  it('is asked about before it is saved', async () => {
    const cookie = await registerAdmin();

    expect((await create(cookie)).status).toBe(201);
    expect(askedPairs).toEqual(['BTCUSDT']);
  });

  it('is refused, and nothing is saved, when the exchange does not list the pair', async () => {
    const cookie = await registerAdmin();
    exchange.rules = null;

    const res = await create(cookie, { symbol: 'DEGEUSDT' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SYMBOL_NOT_LISTED');
    expect(askedPairs).toEqual(['DEGEUSDT']);
    expect(await BotModel.countDocuments({})).toBe(0);
  });

  it('is refused, and nothing is saved, when the exchange does not answer', async () => {
    const cookie = await registerAdmin();
    exchange.failFacts = true;

    const res = await create(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_NOT_ANSWERING');
    expect(await BotModel.countDocuments({})).toBe(0);
  });

  it('is refused when no exchange is switched on', async () => {
    const cookie = await registerAdmin();

    const res = await create(cookie, {}, appWithNoMarket);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_NOT_ANSWERING');
    expect(await BotModel.countDocuments({})).toBe(0);
  });

  it('says the identifier is taken without asking the exchange', async () => {
    const cookie = await registerAdmin();
    await savedStrategy(cookie);
    exchange.failFacts = true;

    const res = await create(cookie);

    expect(res.body.error.code).toBe('BOT_KEY_TAKEN');
    expect(askedPairs).toEqual([]);
  });
});

describe('editing a strategy', () => {
  it('asks about the new pair, and keeps the old one when the exchange does not list it', async () => {
    const cookie = await registerAdmin();
    const id = await savedStrategy(cookie);
    exchange.rules = null;

    const res = await edit(cookie, id, { symbol: 'DOGEUSD', name: 'Renamed' });

    expect(res.body.error.code).toBe('SYMBOL_NOT_LISTED');
    expect(askedPairs).toEqual(['DOGEUSD']);
    expect(await storedOf(id)).toMatchObject({ symbol: 'BTCUSDT', name: 'DOGE 5m' });
  });

  it('saves a new pair the exchange trades', async () => {
    const cookie = await registerAdmin();
    const id = await savedStrategy(cookie);

    expect((await edit(cookie, id, { symbol: 'DOGEUSDT' })).status).toBe(200);
    expect(askedPairs).toEqual(['DOGEUSDT']);
    expect((await storedOf(id)).symbol).toBe('DOGEUSDT');
  });

  it.each([
    ['the pair is not sent', { name: 'Renamed' }],
    ['the same pair is sent again', { name: 'Renamed', symbol: 'btcusdt' }],
    ['the same exchanges are sent again', { name: 'Renamed', supportedExchanges: ['binance'] }],
  ])('does not need the exchange when %s', async (_case, body) => {
    const cookie = await registerAdmin();
    const id = await savedStrategy(cookie);
    exchange.failFacts = true;

    expect((await edit(cookie, id, body)).status).toBe(200);
    expect(askedPairs).toEqual([]);
  });

  it('asks again when an exchange is added: its market has not been asked about this pair', async () => {
    const cookie = await registerAdmin();
    const id = await savedStrategy(cookie);
    exchange.rules = null;

    const res = await edit(cookie, id, { supportedExchanges: ['binance', 'bybit'] });

    expect(res.body.error.code).toBe('SYMBOL_NOT_LISTED');
    expect((await storedOf(id)).supportedExchanges).toEqual(['binance']);
  });
});

describe('publishing a strategy', () => {
  it('asks again, and leaves a draft whose pair the exchange no longer trades', async () => {
    const cookie = await registerAdmin();
    const id = await savedStrategy(cookie);
    exchange.rules = { ...BTCUSDT_RULES, tradable: false };

    const res = await setStatus(cookie, id, 'active');

    expect(res.body.error.code).toBe('SYMBOL_NOT_LISTED');
    expect(askedPairs).toEqual(['BTCUSDT']);
    expect((await storedOf(id)).status).toBe('draft');
  });

  it('asks again before a paused strategy is switched back on', async () => {
    const cookie = await registerAdmin();
    const id = await savedStrategy(cookie);
    expect((await setStatus(cookie, id, 'active')).status).toBe(200);
    expect((await setStatus(cookie, id, 'paused')).status).toBe(200);
    exchange.failFacts = true;

    const res = await setStatus(cookie, id, 'active');

    expect(res.body.error.code).toBe('EXCHANGE_NOT_ANSWERING');
    expect((await storedOf(id)).status).toBe('paused');
  });

  it.each(['paused', 'retired'])(
    'never waits for the exchange to move an active strategy to %s',
    async (status) => {
      const cookie = await registerAdmin();
      const id = await savedStrategy(cookie);
      expect((await setStatus(cookie, id, 'active')).status).toBe(200);
      askedPairs.length = 0;
      exchange.failFacts = true;
      exchange.rules = null;

      expect((await setStatus(cookie, id, status)).status).toBe(200);
      expect(askedPairs).toEqual([]);
      expect((await storedOf(id)).status).toBe(status);
    },
  );
});
