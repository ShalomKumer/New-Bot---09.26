import { describe, expect, it } from 'vitest';
import { heldOrderViewSchema, OUTAGE_RUN_BY_ITSELF_WITHIN_MS } from './held-order.js';

const view = {
  id: 'a',
  connectionId: 'b',
  side: 'buy',
  symbol: 'BTCUSDT',
  exchange: 'binance',
  network: 'testnet',
  signalReceivedAt: '2026-11-25T10:00:00.000Z',
  heldAt: '2026-11-25T10:30:00.000Z',
};

describe('the view of an order that waits for its owner', () => {
  it('lets an action run by itself for 24 hours from the alert', () => {
    expect(OUTAGE_RUN_BY_ITSELF_WITHIN_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('takes exactly its own fields', () => {
    expect(heldOrderViewSchema.parse(view)).toEqual(view);
  });

  it.each([
    ['an amount', { requestedQuoteQuantity: '100' }],
    ["the exchange's id of the account", { accountExchangeUid: '123' }],
    ["the exchange's own text", { error: 'x' }],
  ])('refuses %s', (_name, extra) => {
    expect(heldOrderViewSchema.safeParse({ ...view, ...extra }).success).toBe(false);
  });
});
