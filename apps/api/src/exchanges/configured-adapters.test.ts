import { describe, expect, it } from 'vitest';
import { createTestEnv } from '../test/helpers.js';
import { configuredExchangeAdapters } from './configured-adapters.js';

describe('configuredExchangeAdapters', () => {
  it('has no adapter until one is switched on', () => {
    expect(configuredExchangeAdapters(createTestEnv())).toEqual([]);
  });

  it('switches Binance on for the testnet', () => {
    const adapters = configuredExchangeAdapters(createTestEnv({ BINANCE_NETWORK: 'testnet' }));

    expect(adapters.map((adapter) => adapter.id)).toEqual(['binance']);
  });
});
