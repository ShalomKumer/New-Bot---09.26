import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { replyWriting } from '../../test/binance-kit.js';
import { ExchangeAdapterError, type ExchangeAdapterFailureReason } from '../adapter.js';
import { BINANCE_BASE_URLS } from './binance-hosts.js';
import { createBinanceAdapter } from './binance-adapter.js';

// Published, throwaway example values from Binance's documentation: nothing here is a key of anyone's.
const API_KEY = 'vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A';
const API_SECRET = 'NhqPtmdSJYdKjVHjA7PZj4Mge3R5YNiP1e3UZjInClVN65XAbvqqM6A7H5fATj0j';
const credentials = { apiKey: API_KEY, apiSecret: API_SECRET };
const NOW = 1_700_000_000_000;

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The real account's reply: an ordinary real account says `canWithdraw: true` - the flag describes the account, never the key. */
const account = (overrides: Record<string, unknown> = {}) => ({
  canTrade: true,
  canWithdraw: true,
  canDeposit: true,
  accountType: 'SPOT',
  permissions: ['SPOT'],
  uid: 354937868,
  balances: [],
  ...overrides,
});

/** The permissions of a key: trade-only, locked to an address. */
const restrictions = (overrides: Record<string, unknown> = {}) => ({
  ipRestrict: true,
  createTime: 1623840271000,
  enableReading: true,
  enableWithdrawals: false,
  enableInternalTransfer: false,
  enableMargin: false,
  enableFutures: false,
  permitsUniversalTransfer: false,
  enableVanillaOptions: false,
  enableFixApiTrade: false,
  enableFixReadOnly: true,
  enableSpotAndMarginTrading: true,
  enablePortfolioMarginTrading: false,
  ...overrides,
});

interface Call {
  readonly url: URL;
  readonly init: RequestInit;
}

/** Routes by path, like the exchange: the account, the key's permissions, and anything else is a failure of the test. */
const fakeRealBinance = (routes: Record<string, () => Response | Error>) => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, init: init ?? {} });
    const route = routes[url.pathname];
    if (route === undefined) throw new Error(`the test did not expect a call to ${url.pathname}`);
    const answer = route();
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const adapter = createBinanceAdapter({
    network: 'mainnet',
    fetchImpl: impl as unknown as typeof fetch,
    now: () => NOW,
  });
  return { adapter, calls };
};

const goodRoutes = (keyOverrides: Record<string, unknown> = {}, accountOverrides = {}) => ({
  '/api/v3/account': () => jsonResponse(account(accountOverrides)),
  '/sapi/v1/account/apiRestrictions': () => jsonResponse(restrictions(keyOverrides)),
});

const expectFailure = async (
  promise: Promise<unknown>,
  reason: ExchangeAdapterFailureReason,
): Promise<void> => {
  const error: unknown = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ExchangeAdapterError);
  expect((error as ExchangeAdapterError).reason).toBe(reason);
};

describe('the adapter of the real market', () => {
  it('is the Binance adapter of the mainnet, and the other one is the testnet’s', () => {
    expect(createBinanceAdapter({ network: 'mainnet' })).toMatchObject({
      id: 'binance',
      network: 'mainnet',
    });
    expect(createBinanceAdapter().network).toBe('testnet');
    expect(createBinanceAdapter({ network: 'testnet' }).network).toBe('testnet');
  });

  it('has its own host, a constant of a closed map: the real exchange for the real market, the testnet for the testnet, and no other', () => {
    expect(BINANCE_BASE_URLS).toEqual({
      testnet: 'https://testnet.binance.vision',
      mainnet: 'https://api.binance.com',
    });
  });
});

describe('a good key of the real market', () => {
  it('is verified: the account’s uid, trading, no withdrawal, and a scope that is verified', async () => {
    const { adapter } = fakeRealBinance(goodRoutes());

    await expect(adapter.verifyApiKey(credentials)).resolves.toEqual({
      accountId: '354937868',
      canTrade: true,
      canWithdraw: false,
      keyScope: 'verified',
    });
  });

  it('is verified for an account in a trade group: the reply of a real sub-account on 2026-12-10, which lists TRD_GRP_082 and not SPOT', async () => {
    const { adapter } = fakeRealBinance(goodRoutes({}, { permissions: ['TRD_GRP_082'] }));

    await expect(adapter.verifyApiKey(credentials)).resolves.toEqual({
      accountId: '354937868',
      canTrade: true,
      canWithdraw: false,
      keyScope: 'verified',
    });
  });

  it('reads an account id of 19 digits digit for digit, as it does on the testnet', async () => {
    const { adapter } = fakeRealBinance({
      ...goodRoutes(),
      '/api/v3/account': () => replyWriting(account(), 'uid', '1234567890123456789'),
    });

    await expect(adapter.verifyApiKey(credentials)).resolves.toMatchObject({
      accountId: '1234567890123456789',
    });
  });

  it('asks the real exchange and nothing else - the account and the key’s own permissions, both signed, both read only - and never the testnet', async () => {
    const { adapter, calls } = fakeRealBinance(goodRoutes());

    await adapter.verifyApiKey(credentials);

    expect(calls.map((call) => call.url.pathname)).toEqual([
      '/api/v3/account',
      '/sapi/v1/account/apiRestrictions',
    ]);
    for (const call of calls) {
      expect(call.url.origin).toBe('https://api.binance.com');
      expect(call.init.method).toBe('GET');
      expect(call.init.headers).toEqual({ 'X-MBX-APIKEY': API_KEY });
      expect(call.url.searchParams.get('signature')).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(JSON.stringify(calls.map((call) => call.url.href))).not.toContain('testnet');
    expect(JSON.stringify(calls.map((call) => call.url.href))).not.toContain(API_SECRET);
  });

  it('reads the withdrawal flag from the KEY: an ordinary real account says canWithdraw: true, and that refuses nothing', async () => {
    const { adapter } = fakeRealBinance(goodRoutes({}, { canWithdraw: true }));

    expect((await adapter.verifyApiKey(credentials)).canWithdraw).toBe(false);
  });

  it('is also fine when the account’s flag says false: the key still decides', async () => {
    const { adapter } = fakeRealBinance(
      goodRoutes({ enableWithdrawals: true }, { canWithdraw: false }),
    );

    expect((await adapter.verifyApiKey(credentials)).canWithdraw).toBe(true);
  });
});

describe('a key of the real market that must not be kept', () => {
  it.each(['enableWithdrawals', 'enableInternalTransfer', 'permitsUniversalTransfer'])(
    'is one that can withdraw when %s is on',
    async (flag) => {
      const { adapter } = fakeRealBinance(goodRoutes({ [flag]: true }));

      expect((await adapter.verifyApiKey(credentials)).canWithdraw).toBe(true);
    },
  );

  it.each([
    'enableMargin',
    'enableFutures',
    'enableVanillaOptions',
    'enablePortfolioMarginTrading',
  ])('is too broad when %s is on', async (flag) => {
    const { adapter } = fakeRealBinance(goodRoutes({ [flag]: true }));

    expect(await adapter.verifyApiKey(credentials)).toMatchObject({
      canWithdraw: false,
      keyScope: 'too_broad',
    });
  });

  it('is not locked to an address when ipRestrict is off', async () => {
    const { adapter } = fakeRealBinance(goodRoutes({ ipRestrict: false }));

    expect(await adapter.verifyApiKey(credentials)).toMatchObject({
      keyScope: 'not_ip_restricted',
    });
  });

  it('cannot trade when the key may not trade on the spot market, even if the account may', async () => {
    const { adapter } = fakeRealBinance(goodRoutes({ enableSpotAndMarginTrading: false }));

    expect((await adapter.verifyApiKey(credentials)).canTrade).toBe(false);
  });

  it('cannot trade when the account has no spot permission, even if the key may', async () => {
    const { adapter } = fakeRealBinance(goodRoutes({}, { permissions: ['MARGIN'] }));

    expect((await adapter.verifyApiKey(credentials)).canTrade).toBe(false);
  });

  it.each([
    ['the account may not trade', {}, { permissions: ['TRD_GRP_082'], canTrade: false }],
    [
      'the key may not trade on the spot market',
      { enableSpotAndMarginTrading: false },
      { permissions: ['TRD_GRP_082'] },
    ],
    ['the account names no type', {}, { permissions: ['TRD_GRP_082'], accountType: undefined }],
    [
      'the account is not of type SPOT',
      {},
      { permissions: ['TRD_GRP_082'], accountType: 'MARGIN' },
    ],
  ])(
    'cannot trade, for an account in a trade group, when %s',
    async (_why, keyOverrides, accountOverrides) => {
      const { adapter } = fakeRealBinance(goodRoutes(keyOverrides, accountOverrides));

      expect((await adapter.verifyApiKey(credentials)).canTrade).toBe(false);
    },
  );
});

describe('a key of the real market that cannot be read', () => {
  it('is refused as unknown when a permission field is missing - it never reads as "off"', async () => {
    const body = restrictions();
    delete (body as Record<string, unknown>)['enableWithdrawals'];
    const { adapter } = fakeRealBinance({
      ...goodRoutes(),
      '/sapi/v1/account/apiRestrictions': () => jsonResponse(body),
    });

    await expectFailure(adapter.verifyApiKey(credentials), 'unknown');
  });

  it('is refused as invalid credentials when the exchange does not accept the key for the permissions call', async () => {
    const { adapter } = fakeRealBinance({
      ...goodRoutes(),
      '/sapi/v1/account/apiRestrictions': () =>
        jsonResponse({ code: -2015, msg: 'Invalid API-key, IP, or permissions for action.' }, 401),
    });

    await expectFailure(adapter.verifyApiKey(credentials), 'invalid_credentials');
  });

  it('is unreachable, and worth trying again, when the exchange fails on the permissions call', async () => {
    const { adapter } = fakeRealBinance({
      ...goodRoutes(),
      '/sapi/v1/account/apiRestrictions': () => jsonResponse({}, 503),
    });

    await expectFailure(adapter.verifyApiKey(credentials), 'unreachable');
  });

  it('never asks about the permissions of a key whose account call failed', async () => {
    const { adapter, calls } = fakeRealBinance({
      '/api/v3/account': () => jsonResponse({ code: -2015, msg: 'x' }, 401),
    });

    await expectFailure(adapter.verifyApiKey(credentials), 'invalid_credentials');
    expect(calls).toHaveLength(1);
  });

  it('is refused before any request when the key is not the shape of Binance’s', async () => {
    const { adapter, calls } = fakeRealBinance(goodRoutes());

    await expectFailure(
      adapter.verifyApiKey({ apiKey: 'short', apiSecret: API_SECRET }),
      'invalid_credentials',
    );
    expect(calls).toHaveLength(0);
  });

  it('never puts what the exchange said, or the key, in what it throws', async () => {
    const { adapter } = fakeRealBinance({
      ...goodRoutes(),
      '/sapi/v1/account/apiRestrictions': () =>
        jsonResponse({ code: -2015, msg: `LEAK ${API_KEY} ${API_SECRET}` }, 401),
    });

    const error = await adapter.verifyApiKey(credentials).catch((caught: unknown) => caught);

    expect(JSON.stringify([String(error), (error as Error).message])).not.toMatch(
      /LEAK|vmPUZE6mv9|NhqPtmdSJY/,
    );
  });
});

describe('the testnet’s adapter next to it', () => {
  it('never asks for the key’s permissions - the testnet has no /sapi, and its account flag is the testnet’s own business', async () => {
    const calls: string[] = [];
    const adapter = createBinanceAdapter({
      network: 'testnet',
      now: () => NOW,
      fetchImpl: (async (input: string | URL | Request) => {
        calls.push(new URL(String(input)).pathname);
        return jsonResponse(account());
      }) as unknown as typeof fetch,
    });

    const info = await adapter.verifyApiKey(credentials);

    expect(calls).toEqual(['/api/v3/account']);
    expect(info.keyScope).toBeUndefined();
    // The testnet reports the flag as true for every account; its adapter ignores it (the decision of 2026-11-22), the real one reads the key.
    expect(info.canWithdraw).toBe(false);
  });
});

describe('the rest of the real adapter goes to the real exchange', () => {
  const FILLED_BUY = {
    symbol: 'BTCUSDT',
    orderId: 28,
    clientOrderId: 'order-1',
    executedQty: '0.001',
    cummulativeQuoteQty: '45',
    status: 'FILLED',
    side: 'BUY',
    fills: [{ qty: '0.001', commission: '0.00000001', commissionAsset: 'BTC' }],
  };

  it('sends an order to the real exchange’s host, once, signed', async () => {
    const { adapter, calls } = fakeRealBinance({ '/api/v3/order': () => jsonResponse(FILLED_BUY) });

    const placed = await adapter.placeMarketBuy(credentials, {
      symbol: 'BTCUSDT',
      clientOrderId: 'order-1',
      quoteAmount: '45',
    });

    expect(placed.state).toBe('filled');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.origin).toBe('https://api.binance.com');
    expect(calls[0]?.url.pathname).toBe('/api/v3/order');
    expect(calls[0]?.init.method).toBe('POST');
  });

  it('reads the rules of a symbol from the real exchange’s host', async () => {
    const info = JSON.parse(
      readFileSync(new URL('./fixtures/exchange-info-BTCUSDT.json', import.meta.url), 'utf8'),
    ) as unknown;
    const { adapter, calls } = fakeRealBinance({
      '/api/v3/exchangeInfo': () => jsonResponse(info),
    });

    const rules = await adapter.getSymbolRules('BTCUSDT');

    expect(rules?.symbol).toBe('BTCUSDT');
    expect(calls[0]?.url.origin).toBe('https://api.binance.com');
  });

  it('keeps the rules of the two markets apart: each adapter has its own memory of them', async () => {
    const info = JSON.parse(
      readFileSync(new URL('./fixtures/exchange-info-BTCUSDT.json', import.meta.url), 'utf8'),
    ) as unknown;
    let asked = 0;
    const fetchImpl = (async () => {
      asked += 1;
      return jsonResponse(info);
    }) as unknown as typeof fetch;
    const testnet = createBinanceAdapter({ network: 'testnet', fetchImpl, now: () => NOW });
    const real = createBinanceAdapter({ network: 'mainnet', fetchImpl, now: () => NOW });

    await testnet.getSymbolRules('BTCUSDT');
    await real.getSymbolRules('BTCUSDT');

    expect(asked).toBe(2);
  });
});
