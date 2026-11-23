import { describe, expect, it } from 'vitest';
import { createExchangeAdapterRegistry, type ExchangeKeyVerifier } from './adapter.js';

const fakeAdapter = (id: ExchangeKeyVerifier['id']): ExchangeKeyVerifier => ({
  id,
  verifyApiKey: async () => ({ accountId: '1', canTrade: true, canWithdraw: false }),
});

describe('createExchangeAdapterRegistry', () => {
  it('resolves an adapter that was registered', () => {
    const binance = fakeAdapter('binance');
    const registry = createExchangeAdapterRegistry([binance]);

    expect(registry.resolve('binance')).toBe(binance);
  });

  it('returns undefined for an exchange with no adapter wired up yet', () => {
    const registry = createExchangeAdapterRegistry([fakeAdapter('binance')]);

    expect(registry.resolve('bybit')).toBeUndefined();
  });

  it('starts empty when constructed with no adapters', () => {
    const registry = createExchangeAdapterRegistry([]);

    expect(registry.resolve('binance')).toBeUndefined();
  });

  it('refuses to construct with two adapters for the same exchange', () => {
    expect(() =>
      createExchangeAdapterRegistry([fakeAdapter('binance'), fakeAdapter('binance')]),
    ).toThrow(/binance/);
  });
});
