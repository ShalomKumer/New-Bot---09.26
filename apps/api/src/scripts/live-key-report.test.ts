import { describe, expect, it } from 'vitest';
import { ExchangeAdapterError, type ExchangeAdapter } from '../exchanges/adapter.js';
import type { KeyRestrictions } from '../exchanges/binance/binance-key-restrictions.js';
import { BTCUSDT_RULES, createFakeExchange } from '../test/fake-exchange.js';
import { reportLiveKey } from './live-key-report.js';

const credentials = { apiKey: 'a-valid-looking-key-123', apiSecret: 'a-valid-looking-secret-456' };

const goodKey: KeyRestrictions = {
  ipLocked: true,
  spotTrading: true,
  movesFunds: [],
  tooBroad: [],
};

/** The real market's adapter, as the report meets it: it says whose account it is and what the account can do. */
const adapterOf = (
  overrides: Partial<ExchangeAdapter> = {},
  balances: Record<string, string> = { USDT: '250', BTC: '0.5' },
): ExchangeAdapter => ({
  ...createFakeExchange(balances, 'mainnet').adapter,
  verifyApiKey: async () => ({
    accountId: '354937868',
    canTrade: true,
    canWithdraw: false,
    keyScope: 'verified',
  }),
  ...overrides,
});

const run = async (
  adapter: ExchangeAdapter,
  restrictions: KeyRestrictions | Error = goodKey,
  symbol = 'BTCUSDT',
) => {
  const lines: string[] = [];
  const result = await reportLiveKey({
    adapter,
    readRestrictions: () =>
      restrictions instanceof Error ? Promise.reject(restrictions) : Promise.resolve(restrictions),
    credentials,
    symbol,
    log: (line) => lines.push(line),
  });
  return { result, text: lines.join('\n'), lines };
};

describe('a look at a good real key', () => {
  it('says the site would keep it, shows the account, what a buy would spend and what a sell would sell, and that nothing was sent', async () => {
    const { result, text } = await run(adapterOf());

    expect(result).toEqual({ outcome: 'would_keep', problems: [] });
    expect(text).toContain('The site WOULD keep this key.');
    expect(text).toContain('354937868');
    expect(text).toContain('Locked to an address: yes');
    expect(text).toContain('Free USDT (every buy would spend all of it): 250');
    expect(text).toContain('Free BTC (every sell would sell all of it): 0.5');
    expect(text).toContain(`the least a buy may spend is ${BTCUSDT_RULES.minQuoteAmount} USDT`);
    expect(text).toContain('Nothing was bought or sold.');
  });

  it('never sends anything: no order is placed', async () => {
    const exchange = createFakeExchange({ USDT: '250', BTC: '0' }, 'mainnet');
    const adapter: ExchangeAdapter = {
      ...exchange.adapter,
      verifyApiKey: async () => ({
        accountId: '1',
        canTrade: true,
        canWithdraw: false,
        keyScope: 'verified',
      }),
    };

    await run(adapter);

    expect(exchange.placements).toHaveLength(0);
  });

  it('says so when the exchange does not list the symbol, and still gives its verdict on the key', async () => {
    const exchange = createFakeExchange({ USDT: '1' }, 'mainnet');
    exchange.rules = null;
    const { result, text } = await run(
      { ...exchange.adapter, verifyApiKey: adapterOf().verifyApiKey },
      goodKey,
      'NOPEUSDT',
    );

    expect(text).toContain('The exchange does not list NOPEUSDT.');
    expect(result.outcome).toBe('would_keep');
  });
});

describe('a look at a key the site would refuse', () => {
  it.each([
    [
      'one that can move money',
      { ...goodKey, movesFunds: ['enableWithdrawals', 'permitsUniversalTransfer'] },
      'the key can move money out',
      'enableWithdrawals, permitsUniversalTransfer',
    ],
    [
      'one that can do more than spot trading',
      { ...goodKey, tooBroad: ['enableFutures'] },
      'the key can do more than spot trading',
      'enableFutures',
    ],
    [
      'one that is not locked to an address',
      { ...goodKey, ipLocked: false },
      'the key is not locked to an address',
      'Locked to an address: NO',
    ],
  ])(
    'says why for %s - by the names of the permissions, so the owner knows what to switch off',
    async (_name, restrictions, problem, shown) => {
      const { result, text } = await run(adapterOf(), restrictions);

      expect(result.outcome).toBe('would_refuse');
      expect(result.problems).toContain(problem);
      expect(text).toContain(shown);
      expect(text).toContain('The site would REFUSE this key');
      expect(text).not.toContain('WOULD keep');
    },
  );

  it('says so for a key that cannot trade', async () => {
    const { result } = await run(
      adapterOf({
        verifyApiKey: async () => ({
          accountId: '1',
          canTrade: false,
          canWithdraw: false,
          keyScope: 'verified',
        }),
      }),
    );

    expect(result.outcome).toBe('would_refuse');
    expect(result.problems).toContain('the key or the account cannot trade on the spot market');
  });

  it('lists every problem it finds, not only the first', async () => {
    const { result } = await run(adapterOf(), {
      ipLocked: false,
      spotTrading: true,
      movesFunds: ['enableWithdrawals'],
      tooBroad: ['enableMargin'],
    });

    expect(result.problems).toHaveLength(3);
  });
});

describe('when the exchange cannot be asked', () => {
  it.each([
    ['invalid_credentials', 'did not accept the key'],
    ['unreachable', 'could not be reached'],
    ['unknown', 'could not be read'],
  ] as const)(
    'says %s in our own words, and ends as "could not ask", not as a verdict',
    async (reason, words) => {
      const { result, text } = await run(
        adapterOf({
          verifyApiKey: () => Promise.reject(new ExchangeAdapterError(reason)),
        }),
      );

      expect(result).toEqual({ outcome: 'could_not_ask', problems: [] });
      expect(text).toContain(words);
    },
  );

  it('says so when the key’s permissions cannot be read', async () => {
    const { result } = await run(adapterOf(), new ExchangeAdapterError('unreachable'));

    expect(result.outcome).toBe('could_not_ask');
  });

  it('still gives the verdict on the key when only the balance cannot be read, and says what failed', async () => {
    const { result, text } = await run(
      adapterOf({ getFreeBalance: () => Promise.reject(new ExchangeAdapterError('unreachable')) }),
    );

    expect(text).toContain('The symbol and the balance could not be read');
    expect(result.outcome).toBe('would_keep');
  });
});

describe('what the report prints', () => {
  it('is never the key, the secret or the text of the exchange', async () => {
    const { text } = await run(
      adapterOf({
        verifyApiKey: () =>
          Promise.reject(
            Object.assign(new ExchangeAdapterError('invalid_credentials'), {
              message: `LEAK ${credentials.apiKey} ${credentials.apiSecret}`,
            }),
          ),
      }),
    );

    expect(text).not.toContain('LEAK');
    expect(text).not.toContain(credentials.apiKey);
    expect(text).not.toContain(credentials.apiSecret);
  });

  it('is never the key or the secret on a good run either', async () => {
    const { text } = await run(adapterOf());

    expect(text).not.toContain(credentials.apiKey);
    expect(text).not.toContain(credentials.apiSecret);
  });
});
