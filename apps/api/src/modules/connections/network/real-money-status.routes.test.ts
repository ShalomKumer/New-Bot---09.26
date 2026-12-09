import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import type { ExchangeKeyVerifier } from '../../../exchanges/adapter.js';
import type { SymbolMarket } from '../../bots/symbol-check/symbol-check.js';
import { tradesAnyPair } from '../../../test/fake-exchange.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { createRealMoneyGate } from './real-money-gate.js';
import { realMoneyExchanges } from './real-money-status.js';
import { createExchangeAdapterRegistry } from '../../../exchanges/adapter.js';

useMemoryMongo();

const baseEnv = createTestEnv();
const PASSWORD = 'correct horse battery staple';

const adapterOf = (network: 'testnet' | 'mainnet'): ExchangeKeyVerifier & SymbolMarket => ({
  id: 'binance',
  network,
  getSymbolRules: tradesAnyPair,
  verifyApiKey: async () => ({ accountId: 'uid', canTrade: true, canWithdraw: false }),
});

const appFor = (open: boolean, networks: readonly ('testnet' | 'mainnet')[]) =>
  createApp({
    env: { ...baseEnv, REAL_MONEY_OPEN: open },
    logger: createTestLogger(baseEnv),
    isDatabaseConnected: () => true,
    exchangeAdapters: networks.map(adapterOf),
  });

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

let people = 0;
const signedIn = async (app: ReturnType<typeof appFor>, { verified = true } = {}) => {
  people += 1;
  const res = await request(app)
    .post('/api/auth/register')
    .send({
      email: `status-${String(people)}@example.com`,
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });
  expect(res.status).toBe(201);
  if (verified) {
    await UserModel.updateOne(
      { _id: res.body.user.id as string },
      { $set: { emailVerified: true } },
    );
  }
  return cookieOf(res);
};

describe('the exchanges that are open for real money (the pure rule)', () => {
  const both = createExchangeAdapterRegistry([adapterOf('testnet'), adapterOf('mainnet')]);
  const testnetOnly = createExchangeAdapterRegistry([adapterOf('testnet')]);

  it('names an exchange only when the switch is on AND the server has the adapter of its real market', () => {
    expect(
      realMoneyExchanges({ gate: createRealMoneyGate({ open: true }), adapters: both }),
    ).toEqual(['binance']);
    // On, but no adapter of the real market on this server: nothing to offer (a request would be 503).
    expect(
      realMoneyExchanges({ gate: createRealMoneyGate({ open: true }), adapters: testnetOnly }),
    ).toEqual([]);
    // The adapter is there and the switch is off: nothing to offer (a request would be refused).
    expect(
      realMoneyExchanges({ gate: createRealMoneyGate({ open: false }), adapters: both }),
    ).toEqual([]);
  });

  it('never names an exchange that has no adapter at all (Bybit has none yet)', () => {
    expect(
      realMoneyExchanges({ gate: createRealMoneyGate({ open: true }), adapters: both }),
    ).not.toContain('bybit');
  });
});

describe('GET /api/real-money', () => {
  it('tells a signed-in person on which exchanges the real market is open, the same for everyone', async () => {
    const app = appFor(true, ['testnet', 'mainnet']);
    const first = await signedIn(app);
    const second = await signedIn(app);

    const one = await request(app).get('/api/real-money').set('Cookie', first);
    const two = await request(app).get('/api/real-money').set('Cookie', second);

    expect(one.status).toBe(200);
    expect(one.body).toEqual({ exchanges: ['binance'] });
    expect(two.body).toEqual(one.body);
    // Never cached by the browser (iron rule S9: every answer of the API is no-store).
    expect(one.headers['cache-control']).toMatch(/no-store/);
  });

  it('says nothing is open while the switch is off, or while the server has no real market', async () => {
    const closed = appFor(false, ['testnet', 'mainnet']);
    const noMarket = appFor(true, ['testnet']);

    const a = await request(closed)
      .get('/api/real-money')
      .set('Cookie', await signedIn(closed));
    const b = await request(noMarket)
      .get('/api/real-money')
      .set('Cookie', await signedIn(noMarket));

    expect(a.status).toBe(200);
    expect(a.body).toEqual({ exchanges: [] });
    expect(b.body).toEqual({ exchanges: [] });
  });

  it('is closed to a stranger and to an address that was never verified', async () => {
    const app = appFor(true, ['testnet', 'mainnet']);

    const stranger = await request(app).get('/api/real-money');
    const unverified = await request(app)
      .get('/api/real-money')
      .set('Cookie', await signedIn(app, { verified: false }));

    expect(stranger.status).toBe(401);
    expect(unverified.status).toBe(403);
  });

  it('answers with nothing but the list: no person, no setting of the server', async () => {
    const app = appFor(true, ['testnet', 'mainnet']);

    const res = await request(app)
      .get('/api/real-money')
      .set('Cookie', await signedIn(app));

    expect(Object.keys(res.body)).toEqual(['exchanges']);
  });
});
