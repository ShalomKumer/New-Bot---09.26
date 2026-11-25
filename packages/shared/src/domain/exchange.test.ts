import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXCHANGE_NETWORK,
  exchangeIdSchema,
  exchangeNetworkSchema,
  isSupportedExchange,
  SUPPORTED_EXCHANGES,
} from './exchange.js';

describe('exchangeNetworkSchema', () => {
  it('knows the testnet and the real exchange, and nothing else', () => {
    expect(exchangeNetworkSchema.options).toEqual(['testnet', 'mainnet']);
    expect(() => exchangeNetworkSchema.parse('live')).toThrow();
    expect(() => exchangeNetworkSchema.parse('MAINNET')).toThrow();
    expect(() => exchangeNetworkSchema.parse('')).toThrow();
  });

  it('defaults to play money: the real exchange is never what an omission means', () => {
    expect(DEFAULT_EXCHANGE_NETWORK).toBe('testnet');
  });
});

describe('exchangeIdSchema', () => {
  it('accepts known exchanges', () => {
    expect(exchangeIdSchema.parse('binance')).toBe('binance');
    expect(exchangeIdSchema.parse('bybit')).toBe('bybit');
  });

  it('rejects anything else', () => {
    expect(() => exchangeIdSchema.parse('kraken')).toThrow();
    expect(() => exchangeIdSchema.parse('')).toThrow();
    expect(() => exchangeIdSchema.parse('BINANCE')).toThrow();
  });
});

describe('isSupportedExchange', () => {
  it('is true only for exchanges with a live adapter', () => {
    expect(isSupportedExchange('binance')).toBe(true);
  });

  it('is false for an exchange that is modelled but not yet wired up', () => {
    // bybit is a valid ExchangeId but has no adapter yet - users must not be able to pick it.
    expect(isSupportedExchange('bybit')).toBe(false);
  });

  it('is false for unknown, empty, and wrong-case values', () => {
    expect(isSupportedExchange('kraken')).toBe(false);
    expect(isSupportedExchange('')).toBe(false);
    expect(isSupportedExchange('Binance')).toBe(false);
  });

  it('agrees with the supported list', () => {
    for (const id of SUPPORTED_EXCHANGES) {
      expect(isSupportedExchange(id)).toBe(true);
    }
  });
});
