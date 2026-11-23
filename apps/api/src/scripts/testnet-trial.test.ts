import { describe, expect, it, vi } from 'vitest';
import { ExchangeAdapterError, type ExchangeAdapter } from '../exchanges/adapter.js';
import {
  ExchangeOrderError,
  type PlacedOrder,
  type SymbolRules,
} from '../exchanges/exchange-order.types.js';
import { runTestnetTrial } from './testnet-trial.js';

const SECRET = 'trial-secret-SENTINEL-0123456789';
const KEY = 'trialKeyABCDEFGHIJKLMNOP';
const credentials = { apiKey: KEY, apiSecret: SECRET };

const RULES: SymbolRules = {
  symbol: 'ADAUSDT',
  baseAsset: 'ADA',
  quoteAsset: 'USDT',
  tradable: true,
  marketBuyByQuoteAllowed: true,
  quoteDecimals: 8,
  marketSellStep: '0.1',
  marketSellMinQuantity: '0.1',
  marketSellMaxQuantity: '1000',
  minQuoteAmount: '5',
};

const order = (overrides: Partial<PlacedOrder> = {}): PlacedOrder => ({
  exchangeOrderId: '28',
  clientOrderId: 'x',
  symbol: 'ADAUSDT',
  side: 'buy',
  state: 'filled',
  executedQuantity: '13.3',
  executedQuoteAmount: '6',
  averagePrice: '0.45112781',
  commissions: [{ asset: 'BNB', amount: '0.001' }],
  ...overrides,
});

/** An adapter that behaves, and remembers what it was asked to place so that it can describe it later; each test changes the one thing it is about. */
const fakeAdapter = (overrides: Partial<ExchangeAdapter> = {}) => {
  const placed = new Map<string, PlacedOrder>();
  const base = {
    id: 'binance',
    verifyApiKey: vi.fn(async () => ({ accountId: '1', canTrade: true, canWithdraw: false })),
    getSymbolRules: vi.fn(async () => RULES),
    getFreeBalance: vi.fn(async (_c, asset: string) => (asset === 'USDT' ? '10000' : '13.35')),
    placeMarketBuy: vi.fn(async (_c, request) => {
      const made = order({ clientOrderId: request.clientOrderId });
      placed.set(request.clientOrderId, made);
      return made;
    }),
    placeMarketSell: vi.fn(async (_c, request) => {
      const made = order({
        clientOrderId: request.clientOrderId,
        side: 'sell',
        exchangeOrderId: '29',
        executedQuantity: request.quantity,
      });
      placed.set(request.clientOrderId, made);
      return made;
    }),
    getOrderByClientId: vi.fn(async (_c, _s, id: string) => placed.get(id) ?? null),
  };
  return { ...base, ...overrides } as ExchangeAdapter & typeof base;
};

const run = async (adapter: ExchangeAdapter, quoteAmount = '6') => {
  const lines: string[] = [];
  let n = 0;
  const result = await runTestnetTrial({
    adapter,
    credentials,
    symbol: 'ADAUSDT',
    quoteAmount,
    log: (line) => lines.push(line),
    makeId: () => `id-${String(n++)}`,
  });
  return { result, lines, text: lines.join('\n') };
};

describe('the walk against the testnet', () => {
  it('goes through in the order the engine will use: key, rules, balance, buy, ask, balance, sell, ask', async () => {
    const adapter = fakeAdapter();

    const { result, text } = await run(adapter);

    expect(result).toEqual({ outcome: 'done' });
    expect(adapter.verifyApiKey).toHaveBeenCalledTimes(1);
    expect(adapter.placeMarketBuy).toHaveBeenCalledTimes(1);
    expect(adapter.placeMarketSell).toHaveBeenCalledTimes(1);
    expect(adapter.getOrderByClientId).toHaveBeenCalledTimes(2);
    expect(text).toContain('Bought: buy filled: 13.3 for 6');
    expect(text).toContain('Sold: sell filled');
    expect(text).toContain('describes the same order');
  });

  it("sends the dollars floored to the symbol's decimals and the coin floored to its step", async () => {
    const adapter = fakeAdapter({
      getFreeBalance: vi.fn(async (_c, asset: string) => (asset === 'USDT' ? '10000' : '13.38999')),
    });

    await run(adapter, '6.123456789');

    expect(adapter.placeMarketBuy.mock.calls[0]?.[1].quoteAmount).toBe('6.12345678');
    expect(adapter.placeMarketSell.mock.calls[0]?.[1].quantity).toBe('13.3');
  });

  it("uses an id of Binance's shape for each order, and a different one for the sell", async () => {
    const adapter = fakeAdapter();

    await run(adapter);

    const buyId = adapter.placeMarketBuy.mock.calls[0]?.[1].clientOrderId ?? '';
    const sellId = adapter.placeMarketSell.mock.calls[0]?.[1].clientOrderId ?? '';
    expect(buyId).toMatch(/^[A-Za-z0-9_-]{1,36}$/);
    expect(sellId).toMatch(/^[A-Za-z0-9_-]{1,36}$/);
    expect(buyId).not.toBe(sellId);
  });

  it('never writes the key or the secret', async () => {
    const { text } = await run(fakeAdapter());

    expect(text).not.toContain(KEY);
    expect(text).not.toContain(SECRET);
  });
});

describe('a holding larger than one sell may sell', () => {
  it("sells at most the exchange's maximum in one order, floored to the step", async () => {
    const adapter = fakeAdapter({
      getFreeBalance: vi.fn(async (_c, asset: string) => (asset === 'USDT' ? '10000' : '5000.55')),
      getSymbolRules: vi.fn(async () => ({ ...RULES, marketSellMaxQuantity: '1000.05' })),
    });

    await run(adapter);

    expect(adapter.placeMarketSell.mock.calls[0]?.[1].quantity).toBe('1000');
  });
});

describe('when the testnet or the account is not ready, which is not a failure', () => {
  it.each([
    [
      'a key that is not accepted',
      {
        verifyApiKey: vi.fn(async () => {
          throw new ExchangeAdapterError('invalid_credentials');
        }),
      },
      /make a key at testnet\.binance\.vision/,
    ],
    [
      'a key that cannot trade',
      {
        verifyApiKey: vi.fn(async () => ({ accountId: '1', canTrade: false, canWithdraw: false })),
      },
      /cannot trade/,
    ],
    [
      'a symbol the testnet does not list',
      { getSymbolRules: vi.fn(async () => null) },
      /does not list ADAUSDT/,
    ],
    [
      'a symbol that is not trading',
      { getSymbolRules: vi.fn(async () => ({ ...RULES, tradable: false })) },
      /not trading/,
    ],
    [
      'a symbol with no market buy by amount',
      { getSymbolRules: vi.fn(async () => ({ ...RULES, marketBuyByQuoteAllowed: false })) },
      /market buy by amount/,
    ],
    [
      'rules that cannot be read',
      {
        getSymbolRules: vi.fn(async () => {
          throw new ExchangeAdapterError('unreachable');
        }),
      },
      /could not be read \(unreachable\)/,
    ],
    [
      'a balance that cannot be read',
      {
        getFreeBalance: vi.fn(async () => {
          throw new ExchangeAdapterError('unreachable');
        }),
      },
      /balance could not be read/,
    ],
    [
      'no dollars, as after a reset',
      { getFreeBalance: vi.fn(async () => '0') },
      /resets balances from time to time/,
    ],
  ])('says "not ready" for %s, and places nothing', async (_name, overrides, reason) => {
    const adapter = fakeAdapter(overrides as Partial<ExchangeAdapter>);

    const { result } = await run(adapter);

    expect(result.outcome).toBe('not_ready');
    expect(result.reason).toMatch(reason);
    expect(adapter.placeMarketBuy).not.toHaveBeenCalled();
  });

  it('says "not ready" for an amount below the minimum value of an order', async () => {
    const adapter = fakeAdapter();

    const { result } = await run(adapter, '4');

    expect(result).toMatchObject({ outcome: 'not_ready' });
    expect(result.reason).toContain('below the minimum of 5');
    expect(adapter.placeMarketBuy).not.toHaveBeenCalled();
  });
});

describe('when something goes wrong with what was tried', () => {
  it("stops at a refused buy, with our kind of failure and none of the exchange's words", async () => {
    const adapter = fakeAdapter({
      placeMarketBuy: vi.fn(async () => {
        throw new ExchangeOrderError('insufficient_balance', false);
      }),
    });

    const { result, text } = await run(adapter);

    expect(result).toEqual({ outcome: 'failed', reason: 'the buy failed (insufficient_balance)' });
    expect(adapter.getOrderByClientId).not.toHaveBeenCalled();
    expect(adapter.placeMarketSell).not.toHaveBeenCalled();
    expect(text).not.toContain('Asking the exchange');
  });

  it.each([
    ['finds the order', async () => order(), /found: buy filled/],
    ['finds there is none', async () => null, /no such order yet - not proof/],
    [
      'cannot ask',
      async () => {
        throw new ExchangeAdapterError('unreachable');
      },
      /could not ask/,
    ],
  ])(
    'asks the exchange by our id when the outcome of the buy is unknown, and %s',
    async (_name, ask, expected) => {
      const adapter = fakeAdapter({
        placeMarketBuy: vi.fn(async () => {
          throw new ExchangeOrderError('transient', true);
        }),
        getOrderByClientId: vi.fn(ask),
      });

      const { result, text } = await run(adapter);

      expect(result.outcome).toBe('failed');
      expect(result.reason).toContain('the order may exist');
      expect(text).toMatch(expected);
      // Never sent again blind.
      expect(adapter.placeMarketBuy).toHaveBeenCalledTimes(1);
      expect(adapter.placeMarketSell).not.toHaveBeenCalled();
    },
  );

  it('fails when, asked by our id, the exchange does not describe the order that was placed', async () => {
    const adapter = fakeAdapter({
      getOrderByClientId: vi.fn(async () => order({ exchangeOrderId: '999' })),
    });

    const { result } = await run(adapter);

    expect(result).toEqual({
      outcome: 'failed',
      reason: 'asked by our id, the exchange did not describe the same order',
    });
    expect(adapter.placeMarketSell).not.toHaveBeenCalled();
  });

  it("fails without selling when what is held is below a sell's minimum", async () => {
    const adapter = fakeAdapter({
      getFreeBalance: vi.fn(async (_c, asset: string) => (asset === 'USDT' ? '10000' : '0.05')),
    });

    const { result } = await run(adapter);

    expect(result.outcome).toBe('failed');
    expect(result.reason).toContain('below what a market sell may sell');
    expect(adapter.placeMarketSell).not.toHaveBeenCalled();
  });

  it('asks by our id when the outcome of the sell is unknown, and never sends it again', async () => {
    const adapter = fakeAdapter({
      placeMarketSell: vi.fn(async () => {
        throw new ExchangeOrderError('transient', true);
      }),
    });

    const { result, text } = await run(adapter);

    expect(result.outcome).toBe('failed');
    expect(text).toContain('The outcome of the sell was unknown');
    expect(adapter.placeMarketSell).toHaveBeenCalledTimes(1);
  });
});
