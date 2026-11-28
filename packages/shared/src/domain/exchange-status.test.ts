import { describe, expect, it } from 'vitest';
import { exchangeOutageViewSchema, outageOrderViewSchema } from './exchange-status.js';

const order = {
  connectionId: 'conn-1',
  side: 'buy',
  symbol: 'BTCUSDT',
  signalReceivedAt: '2026-11-26T10:00:00.000Z',
  delivery: 'not_sent',
};

const outage = {
  exchange: 'binance',
  network: 'testnet',
  state: 'down',
  since: '2026-11-26T10:00:00.000Z',
  connectionIds: ['conn-1'],
  orders: [order],
};

describe('exchangeOutageViewSchema', () => {
  it('is an allowlist: the keys of the view and of its orders are exactly these', () => {
    expect(Object.keys(exchangeOutageViewSchema.shape).sort()).toEqual(
      ['connectionIds', 'exchange', 'network', 'orders', 'since', 'state'].sort(),
    );
    expect(Object.keys(outageOrderViewSchema.shape).sort()).toEqual(
      ['connectionId', 'delivery', 'side', 'signalReceivedAt', 'symbol'].sort(),
    );
  });

  it('takes an outage with and without orders', () => {
    expect(exchangeOutageViewSchema.safeParse(outage).success).toBe(true);
    expect(exchangeOutageViewSchema.safeParse({ ...outage, orders: [] }).success).toBe(true);
  });

  it('refuses a field it does not know, such as the count of tries or an amount', () => {
    expect(exchangeOutageViewSchema.safeParse({ ...outage, tries: 10 }).success).toBe(false);
    expect(
      exchangeOutageViewSchema.safeParse({ ...outage, orders: [{ ...order, amount: '1' }] })
        .success,
    ).toBe(false);
  });

  it('has the two states a reader can meet, and no "up" or "retrying"', () => {
    for (const state of ['down', 'recovering']) {
      expect(exchangeOutageViewSchema.safeParse({ ...outage, state }).success).toBe(true);
    }
    for (const state of ['up', 'retrying']) {
      expect(exchangeOutageViewSchema.safeParse({ ...outage, state }).success).toBe(false);
    }
  });

  it('says of an order only that it was not sent, or that nobody knows', () => {
    for (const delivery of ['not_sent', 'unknown']) {
      expect(outageOrderViewSchema.safeParse({ ...order, delivery }).success).toBe(true);
    }
    for (const delivery of ['sent', 'filled', 'failed']) {
      expect(outageOrderViewSchema.safeParse({ ...order, delivery }).success).toBe(false);
    }
  });
});
