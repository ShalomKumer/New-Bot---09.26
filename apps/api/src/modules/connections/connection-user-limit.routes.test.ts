import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import type { ExchangeKeyVerifier } from '../../exchanges/adapter.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  RISK_ACCEPTED,
  useMemoryMongo,
} from '../../test/helpers.js';
import { UserModel } from '../users/user.model.js';
import type { SymbolMarket } from '../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../test/fake-exchange.js';

useMemoryMongo();

const testEnv = createTestEnv();
const PASSWORD = 'correct horse battery staple';

let exchangeCalls = 0;
const adapter: ExchangeKeyVerifier & SymbolMarket = {
  id: 'binance',
  network: 'testnet',
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async ({ apiKey }) => {
    exchangeCalls += 1;
    return { accountId: `uid-of-${apiKey}`, canTrade: true, canWithdraw: false };
  },
};

const logger = createTestLogger(testEnv);
/** The people are made on an app under test settings, where the limits are off (registering has its own limit per address). */
const setupApp = createApp({
  env: testEnv,
  logger,
  isDatabaseConnected: () => true,
  exchangeAdapters: [adapter],
});
/** The same site with its limits ON: the settings of a real server decide it, and a test of the limit runs under them. */
const limitedApp = createApp({
  env: { ...testEnv, NODE_ENV: 'development' },
  logger,
  isDatabaseConnected: () => true,
  exchangeAdapters: [adapter],
});

beforeEach(() => {
  exchangeCalls = 0;
});

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string) => {
  const res = await request(setupApp)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  await UserModel.updateOne({ _id: res.body.user.id as string }, { $set: { emailVerified: true } });
  return { cookie: cookieOf(res), userId: res.body.user.id as string };
};

let strategies = 0;
const createStrategy = async () => {
  const admin = await registerUser(`limit-admin-${String((strategies += 1))}@example.com`);
  await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(admin.userId, testEnv);
  const created = await request(setupApp)
    .post('/api/admin/bots')
    .set('Cookie', admin.cookie)
    .send({
      key: `limit-bot-${strategies}`,
      name: 'Limit bot',
      symbol: 'BTCUSDT',
      timeframe: '1D',
    });
  await request(setupApp)
    .patch(`/api/admin/bots/${created.body.bot.id}/status`)
    .set('Cookie', admin.cookie)
    .send({ status: 'active' });
  return created.body.bot as { id: string };
};

/** A person with a bot, started through the limited site (that start is the first of their asks). */
const personWithBot = async (email: string) => {
  const person = await registerUser(email);
  const strategy = await createStrategy();
  const started = await request(limitedApp)
    .post('/api/connections')
    .set('Cookie', person.cookie)
    .send({
      botId: strategy.id,
      exchange: 'binance',
      label: 'BTC sub-account',
      subAccountRef: `sub-${email}`,
      apiKey: `a-valid-looking-key-${email}`,
      apiSecret: 'a-valid-looking-secret',
      riskAccepted: RISK_ACCEPTED,
      mode: 'manual',
    });
  expect(started.status).toBe(201);
  return { ...person, id: started.body.connection.id as string };
};

const ask = (cookie: string, id: string, n: number) =>
  request(limitedApp)
    .post(`/api/connections/${id}/account/check`)
    .set('Cookie', cookie)
    .send({
      exchange: 'binance',
      apiKey: `another-valid-looking-key-${String(n)}`,
      apiSecret: 'another-valid-secret',
    });

describe('what makes the site ask the exchange with somebody’s key', () => {
  it('is limited per person: twenty in fifteen minutes across starting a bot and every check, move and replaced key - and the twenty-first never reaches the exchange', async () => {
    const person = await personWithBot('limited@example.com');
    exchangeCalls = 0;

    // The start was the first of the twenty: nineteen more are answered...
    for (let n = 1; n <= 19; n += 1) {
      expect((await ask(person.cookie, person.id, n)).status, `ask ${String(n)}`).toBe(200);
    }
    expect(exchangeCalls).toBe(19);

    // ...and the next is refused before anything is asked, on any of the four routes.
    const over = await ask(person.cookie, person.id, 20);
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe('TOO_MANY_REQUESTS');
    const replace = await request(limitedApp)
      .put(`/api/connections/${person.id}/account/key`)
      .set('Cookie', person.cookie)
      .send({ apiKey: 'a-valid-looking-key-limited@example.com', apiSecret: 'a-new-valid-secret' });
    expect(replace.status).toBe(429);
    expect(exchangeCalls).toBe(19);
  });

  it('counts the person and never the address: another person from the same address is not held up, and the first one still is', async () => {
    const first = await personWithBot('first@example.com');
    for (let n = 1; n <= 19; n += 1) await ask(first.cookie, first.id, n);
    const second = await personWithBot('second@example.com');

    expect((await ask(second.cookie, second.id, 1)).status).toBe(200);
    expect((await ask(first.cookie, first.id, 99)).status).toBe(429);
  });

  it('does not limit what asks nothing of the exchange: looking at a bot and pausing it', async () => {
    const person = await personWithBot('quiet@example.com');
    for (let n = 1; n <= 19; n += 1) await ask(person.cookie, person.id, n);
    expect((await ask(person.cookie, person.id, 20)).status).toBe(429);

    const read = await request(limitedApp)
      .get(`/api/connections/${person.id}`)
      .set('Cookie', person.cookie);
    const pause = await request(limitedApp)
      .patch(`/api/connections/${person.id}/status`)
      .set('Cookie', person.cookie)
      .send({ status: 'paused' });

    expect(read.status).toBe(200);
    expect(pause.status).toBe(200);
  });
});
