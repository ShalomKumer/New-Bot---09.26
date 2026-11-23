import { describe, expect, it } from 'vitest';
import type { SymbolRules } from '../../../exchanges/exchange-order.types.js';
import { sizeOrder } from './size-order.js';

const rules = (overrides: Partial<SymbolRules> = {}): SymbolRules => ({
  symbol: 'ADAUSDT',
  baseAsset: 'ADA',
  quoteAsset: 'USDT',
  tradable: true,
  marketBuyByQuoteAllowed: true,
  quoteDecimals: 8,
  marketSellStep: '0.1',
  marketSellMinQuantity: '0.1',
  marketSellMaxQuantity: null,
  minQuoteAmount: '5',
  ...overrides,
});

describe('sizeOrder: a buy spends all the dollars', () => {
  it('spends the whole free balance, cut down to the decimals the exchange accepts, never rounded up', () => {
    const decision = sizeOrder({
      side: 'buy',
      rules: rules({ quoteDecimals: 2 }),
      freeBalance: '10234.5678',
    });

    expect(decision).toEqual({ kind: 'send', side: 'buy', quoteAmount: '10234.56' });
  });

  it('asks the exchange for the quote asset, so the caller reads the right balance', () => {
    expect(sizeOrder({ side: 'buy', rules: rules(), freeBalance: '100' })).toMatchObject({
      kind: 'send',
    });
  });

  it('fails with "no dollars" when there are none, and sends nothing', () => {
    expect(sizeOrder({ side: 'buy', rules: rules(), freeBalance: '0' })).toEqual({
      kind: 'fail',
      failure: 'insufficient_balance',
    });
  });

  it('fails when the balance is under the least the exchange takes (at the boundary it is still enough)', () => {
    expect(sizeOrder({ side: 'buy', rules: rules(), freeBalance: '4.99999999' })).toEqual({
      kind: 'fail',
      failure: 'insufficient_balance',
    });
    expect(sizeOrder({ side: 'buy', rules: rules(), freeBalance: '5' })).toEqual({
      kind: 'send',
      side: 'buy',
      quoteAmount: '5',
    });
  });

  it('fails when cutting the amount down to the exchange decimals leaves it under the minimum', () => {
    expect(
      sizeOrder({
        side: 'buy',
        rules: rules({ quoteDecimals: 0, minQuoteAmount: '5' }),
        freeBalance: '4.9',
      }),
    ).toEqual({ kind: 'fail', failure: 'insufficient_balance' });
  });

  it('asks nothing of a symbol that has no minimum', () => {
    expect(
      sizeOrder({ side: 'buy', rules: rules({ minQuoteAmount: '0' }), freeBalance: '0.00000001' }),
    ).toMatchObject({ kind: 'send', quoteAmount: '0.00000001' });
  });

  it.each([
    ['does not trade now', { tradable: false }],
    ['does not take a buy by amount', { marketBuyByQuoteAllowed: false }],
  ])(
    'fails as "unsupported" for a symbol that %s, before it looks at the balance',
    (_name, change) => {
      expect(sizeOrder({ side: 'buy', rules: rules(change), freeBalance: '1000' })).toEqual({
        kind: 'fail',
        failure: 'symbol_unsupported',
      });
    },
  );
});

describe('sizeOrder: a sell sells all the coin', () => {
  it('sells the whole free balance, cut down to the exchange step', () => {
    expect(
      sizeOrder({ side: 'sell', rules: rules({ marketSellStep: '0.1' }), freeBalance: '12.3456' }),
    ).toEqual({
      kind: 'send',
      side: 'sell',
      quantity: '12.3',
    });
  });

  it('skips - and never buys - when the account holds none of the coin', () => {
    expect(sizeOrder({ side: 'sell', rules: rules(), freeBalance: '0' })).toEqual({
      kind: 'skip',
      reason: 'nothing_to_sell',
    });
  });

  it('skips when what is held is less than one step, or less than the least the exchange sells', () => {
    expect(
      sizeOrder({
        side: 'sell',
        rules: rules({ marketSellStep: '1', marketSellMinQuantity: '1' }),
        freeBalance: '0.99',
      }),
    ).toEqual({
      kind: 'skip',
      reason: 'nothing_to_sell',
    });
    expect(
      sizeOrder({
        side: 'sell',
        rules: rules({ marketSellStep: '0.1', marketSellMinQuantity: '2' }),
        freeBalance: '1.9',
      }),
    ).toEqual({
      kind: 'skip',
      reason: 'nothing_to_sell',
    });
    expect(
      sizeOrder({
        side: 'sell',
        rules: rules({ marketSellStep: '0.1', marketSellMinQuantity: '2' }),
        freeBalance: '2.05',
      }),
    ).toEqual({
      kind: 'send',
      side: 'sell',
      quantity: '2',
    });
  });

  it('sells at most what the exchange allows in one order', () => {
    expect(
      sizeOrder({
        side: 'sell',
        rules: rules({ marketSellMaxQuantity: '100' }),
        freeBalance: '250.5',
      }),
    ).toEqual({ kind: 'send', side: 'sell', quantity: '100' });
  });

  it('fails as "unsupported" for a symbol that does not trade now', () => {
    expect(
      sizeOrder({ side: 'sell', rules: rules({ tradable: false }), freeBalance: '10' }),
    ).toEqual({
      kind: 'fail',
      failure: 'symbol_unsupported',
    });
  });
});

describe('sizeOrder: money is a string', () => {
  it('keeps every digit of a balance a float could not hold', () => {
    const decision = sizeOrder({
      side: 'buy',
      rules: rules({ quoteDecimals: 8 }),
      freeBalance: '12345678901234.12345678',
    });

    expect(decision).toEqual({ kind: 'send', side: 'buy', quoteAmount: '12345678901234.12345678' });
  });
});
