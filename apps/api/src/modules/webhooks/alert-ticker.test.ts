import { describe, expect, it } from 'vitest';
import { alertNamesStrategyPair } from './alert-ticker.js';

describe('an alert that names the strategy’s pair', () => {
  it('is one with the strategy’s own symbol, for any strategy', () => {
    expect(alertNamesStrategyPair('BTCUSDT', 'BTCUSDT')).toBe(true);
    expect(alertNamesStrategyPair('ETHBTC', 'ETHBTC')).toBe(true);
  });

  it.each(['BTCUSD', 'BTCUSDT', 'BTCUSDC', 'BTCUSDD', 'BTCUSDY', 'BTCUSDF', 'BTCUSDS', 'BTCUSD1'])(
    'is %s for a strategy on BTCUSDT: the same coin, priced in a kind of dollar',
    (ticker) => {
      expect(alertNamesStrategyPair(ticker, 'BTCUSDT')).toBe(true);
    },
  );

  it('is the owner’s examples of 2026-12-10, each for the strategy of its own coin', () => {
    expect(alertNamesStrategyPair('ADAUSDY', 'ADAUSDT')).toBe(true);
    expect(alertNamesStrategyPair('BNBUSDC', 'BNBUSDT')).toBe(true);
    expect(alertNamesStrategyPair('DOGEUSDF', 'DOGEUSDT')).toBe(true);
    expect(alertNamesStrategyPair('SOLUSDD', 'SOLUSDT')).toBe(true);
  });
});

describe('an alert that does not name the strategy’s pair', () => {
  it('is one of another coin, whatever dollar it is priced in', () => {
    expect(alertNamesStrategyPair('ETHUSD', 'BTCUSDT')).toBe(false);
    expect(alertNamesStrategyPair('SOLUSDD', 'BTCUSDT')).toBe(false);
  });

  it('is another coin whose name starts with the strategy’s coin: ETHFI is not ETH, BTCDOM is not BTC', () => {
    expect(alertNamesStrategyPair('ETHFIUSDT', 'ETHUSDT')).toBe(false);
    expect(alertNamesStrategyPair('ETHFIUSD', 'ETHUSDT')).toBe(false);
    expect(alertNamesStrategyPair('BTCDOMUSD', 'BTCUSDT')).toBe(false);
  });

  it('is the coin priced in something that is not a dollar', () => {
    expect(alertNamesStrategyPair('BTCEUR', 'BTCUSDT')).toBe(false);
    expect(alertNamesStrategyPair('BTCTRY', 'BTCUSDT')).toBe(false);
    expect(alertNamesStrategyPair('ETHBTC', 'ETHUSDT')).toBe(false);
  });

  it.each(['BTCUSDTT', 'BTCUSDCX', 'BTCUSD12', 'BTCUS', 'BTC', 'BTCFDUSD', 'BTCUSDUSDT'])(
    'is %s for a strategy on BTCUSDT: "USD" and at most one letter or digit, nothing else',
    (ticker) => {
      expect(alertNamesStrategyPair(ticker, 'BTCUSDT')).toBe(false);
    },
  );

  it('is anything but the exact symbol for a strategy that is not priced in USDT', () => {
    expect(alertNamesStrategyPair('ETHBTC', 'ETHUSDC')).toBe(false);
    expect(alertNamesStrategyPair('ETHUSD', 'ETHUSDC')).toBe(false);
    expect(alertNamesStrategyPair('ETHUSDT', 'ETHBTC')).toBe(false);
  });

  it('is anything but the exact symbol for a strategy whose symbol is USDT alone, with no coin before it', () => {
    expect(alertNamesStrategyPair('USD', 'USDT')).toBe(false);
    expect(alertNamesStrategyPair('USDC', 'USDT')).toBe(false);
  });

  it('is one written in another case: the letters are compared exactly (the alert schema writes them in capitals first)', () => {
    expect(alertNamesStrategyPair('btcusd', 'BTCUSDT')).toBe(false);
    expect(alertNamesStrategyPair('BTCusd', 'BTCUSDT')).toBe(false);
  });
});
