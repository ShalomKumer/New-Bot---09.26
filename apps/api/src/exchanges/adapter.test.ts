import { describe, expect, it } from 'vitest';
import { createExchangeAdapterRegistry, type ExchangeKeyVerifier } from './adapter.js';

const fakeAdapter = (
  id: ExchangeKeyVerifier['id'],
  network: ExchangeKeyVerifier['network'] = 'testnet',
): ExchangeKeyVerifier => ({
  id,
  network,
  verifyApiKey: async () => ({ accountId: '1', canTrade: true, canWithdraw: false }),
});

describe('createExchangeAdapterRegistry', () => {
  it('resolves an adapter that was registered, on its own network', () => {
    const binance = fakeAdapter('binance');
    const registry = createExchangeAdapterRegistry([binance]);

    expect(registry.resolve('binance', 'testnet')).toBe(binance);
  });

  it('never answers for the other network: a bot of one market must not meet the adapter of the other', () => {
    const testnet = fakeAdapter('binance', 'testnet');
    const registry = createExchangeAdapterRegistry([testnet]);

    expect(registry.resolve('binance', 'mainnet')).toBeUndefined();

    const mainnet = fakeAdapter('binance', 'mainnet');
    const both = createExchangeAdapterRegistry([testnet, mainnet]);
    expect(both.resolve('binance', 'testnet')).toBe(testnet);
    expect(both.resolve('binance', 'mainnet')).toBe(mainnet);
  });

  it('returns undefined for an exchange with no adapter wired up yet', () => {
    const registry = createExchangeAdapterRegistry([fakeAdapter('binance')]);

    expect(registry.resolve('bybit', 'testnet')).toBeUndefined();
  });

  it('starts empty when constructed with no adapters', () => {
    const registry = createExchangeAdapterRegistry([]);

    expect(registry.resolve('binance', 'testnet')).toBeUndefined();
    expect(registry.resolve('binance', 'mainnet')).toBeUndefined();
  });

  it('refuses to construct with two adapters for the same exchange and network', () => {
    expect(() =>
      createExchangeAdapterRegistry([fakeAdapter('binance'), fakeAdapter('binance')]),
    ).toThrow(/binance testnet/);
  });
});
