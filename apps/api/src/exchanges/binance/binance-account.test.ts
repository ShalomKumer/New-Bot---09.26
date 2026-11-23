import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ExchangeAdapterError } from '../adapter.js';
import { accountCanWithdraw } from './binance-account.js';
import { BINANCE_TESTNET_BASE_URL, createBinanceHttp } from './binance-http.js';
import {
  API_KEY,
  API_SECRET,
  credentials,
  fakeBinance,
  jsonResponse,
} from '../../test/binance-kit.js';
import { signQuery } from './sign.js';

const account = (balances: unknown) => ({
  canTrade: true,
  canWithdraw: false,
  permissions: ['SPOT'],
  uid: 354937868,
  balances,
});

describe('the free balance of an asset', () => {
  const balances = [
    { asset: 'USDT', free: '10000.00000000', locked: '0.00000000' },
    { asset: 'ADA', free: '22.20000000', locked: '5.00000000' },
  ];

  it('is the free amount only, as a decimal string without the zeros that carry no value', async () => {
    // A fresh reply for each question: a reply's body can be read only once.
    const { adapter } = fakeBinance(() => jsonResponse(account(balances)));

    await expect(adapter.getFreeBalance(credentials, 'USDT')).resolves.toBe('10000');
    await expect(adapter.getFreeBalance(credentials, 'ADA')).resolves.toBe('22.2');
  });

  it('is "0" for an asset the account does not list: the exchange leaves out a zero balance', async () => {
    const { adapter } = fakeBinance(jsonResponse(account(balances)));

    await expect(adapter.getFreeBalance(credentials, 'BTC')).resolves.toBe('0');
  });

  it('asks the account endpoint with a signed read, and never puts the secret in it', async () => {
    const { adapter, calls } = fakeBinance(jsonResponse(account(balances)));

    await adapter.getFreeBalance(credentials, 'USDT');

    const call = calls[0]!;
    expect(call.init.method).toBe('GET');
    expect(call.url.pathname).toBe('/api/v3/account');
    expect(call.init.headers).toEqual({ 'X-MBX-APIKEY': API_KEY });
    const search = call.url.search.slice(1);
    const signed = search.slice(0, search.lastIndexOf('&signature='));
    expect(call.url.searchParams.get('signature')).toBe(signQuery(signed, API_SECRET));
    expect(call.url.href).not.toContain(API_SECRET);
  });

  it('does not trust a balance that is not a plain decimal string', async () => {
    for (const free of [10, '1e3', '-1', '', null]) {
      const { adapter } = fakeBinance(
        jsonResponse(account([{ asset: 'USDT', free, locked: '0' }])),
      );

      await expect(adapter.getFreeBalance(credentials, 'USDT'), String(free)).rejects.toMatchObject(
        {
          reason: 'unknown',
        },
      );
    }
    const { adapter } = fakeBinance(jsonResponse({ canTrade: true }));
    await expect(adapter.getFreeBalance(credentials, 'USDT')).rejects.toMatchObject({
      reason: 'unknown',
    });
  });

  it('is "could not ask" when the exchange cannot be reached, or does not accept the key', async () => {
    await expect(
      fakeBinance(new Response('', { status: 503 })).adapter.getFreeBalance(credentials, 'USDT'),
    ).rejects.toMatchObject({ reason: 'unreachable' });
    await expect(
      fakeBinance(jsonResponse({ code: -2015, msg: 'x' }, 401)).adapter.getFreeBalance(
        credentials,
        'USDT',
      ),
    ).rejects.toMatchObject({ reason: 'invalid_credentials' });
  });

  it('sends nothing for an asset that is not one, or for credentials of the wrong shape', async () => {
    const { adapter, impl } = fakeBinance(jsonResponse(account(balances)));

    await expect(adapter.getFreeBalance(credentials, 'usdt')).rejects.toBeInstanceOf(
      ExchangeAdapterError,
    );
    await expect(adapter.getFreeBalance(credentials, 'USDT&x=1')).rejects.toBeInstanceOf(
      ExchangeAdapterError,
    );
    await expect(adapter.getFreeBalance(credentials, '')).rejects.toBeInstanceOf(
      ExchangeAdapterError,
    );
    await expect(
      adapter.getFreeBalance({ apiKey: 'bad\r\nkey', apiSecret: API_SECRET }, 'USDT'),
    ).rejects.toMatchObject({ reason: 'invalid_credentials' });

    expect(impl).not.toHaveBeenCalled();
  });
});

describe('the testnet-only exception for the withdrawal flag (docs/engine.md, decision 11)', () => {
  it("is on only for the testnet: on any other host the exchange's own value is read", () => {
    expect(accountCanWithdraw(true, BINANCE_TESTNET_BASE_URL)).toBe(false);
    expect(accountCanWithdraw(false, BINANCE_TESTNET_BASE_URL)).toBe(false);

    for (const host of [
      'https://api.binance.com',
      'https://testnet.binance.vision.evil.example',
      'http://testnet.binance.vision',
      '',
    ]) {
      expect(accountCanWithdraw(true, host), host).toBe(true);
      expect(accountCanWithdraw(false, host), host).toBe(false);
    }
  });

  it("is tied to the one host the adapter really asks, which is the testnet's and a constant", async () => {
    expect(BINANCE_TESTNET_BASE_URL).toBe('https://testnet.binance.vision');
    expect(createBinanceHttp().baseUrl).toBe(BINANCE_TESTNET_BASE_URL);
    // Every kind of request the adapter makes goes to that host and no other.
    const { adapter, calls } = fakeBinance(() => jsonResponse(account([])));
    await adapter.verifyApiKey(credentials);
    await adapter.getFreeBalance(credentials, 'USDT');
    await adapter
      .placeMarketBuy(credentials, { symbol: 'ADAUSDT', clientOrderId: 'x', quoteAmount: '6' })
      .catch(() => undefined);
    await adapter.getOrderByClientId(credentials, 'ADAUSDT', 'x').catch(() => undefined);
    await adapter.getSymbolRules('ADAUSDT').catch(() => undefined);
    expect(calls.length).toBeGreaterThanOrEqual(5);
    for (const call of calls) expect(call.url.origin).toBe(BINANCE_TESTNET_BASE_URL);
  });

  it('is used by the Binance account reader and nowhere else under exchanges/', () => {
    const root = new URL('../', import.meta.url);
    const users = (readdirSync(root, { recursive: true }) as string[])
      .map((path) => path.replace(/\\/g, '/'))
      .filter((path) => path.endsWith('.ts') && !path.endsWith('.test.ts'))
      .filter((path) => readFileSync(new URL(path, root), 'utf8').includes('accountCanWithdraw'));

    expect(users).toEqual(['binance/binance-account.ts']);
  });

  it('keeps the reading of the flag strict: a reply without it still fails, it is never taken as false', async () => {
    const { canWithdraw: _removed, ...withoutFlag } = account([]);
    const { adapter } = fakeBinance(jsonResponse(withoutFlag));

    await expect(adapter.verifyApiKey(credentials)).rejects.toMatchObject({ reason: 'unknown' });
  });
});
