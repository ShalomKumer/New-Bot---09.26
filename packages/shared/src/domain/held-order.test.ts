import { describe, expect, it } from 'vitest';
import {
  HELD_ORDER_REASONS,
  heldOrderViewSchema,
  heldReasonSchema,
  OUTAGE_RUN_BY_ITSELF_WITHIN_MS,
} from './held-order.js';

const view = {
  id: 'a',
  connectionId: 'b',
  side: 'buy',
  symbol: 'BTCUSDT',
  exchange: 'binance',
  network: 'testnet',
  signalReceivedAt: '2026-11-25T10:00:00.000Z',
  heldAt: '2026-11-25T10:30:00.000Z',
  reason: 'exchange_failures',
};

describe('the view of an order that waits for its owner', () => {
  it('lets an action run by itself for 24 hours from the alert', () => {
    expect(OUTAGE_RUN_BY_ITSELF_WITHIN_MS).toBe(24 * 60 * 60 * 1000);
  });

  it('takes exactly its own fields', () => {
    expect(heldOrderViewSchema.parse(view)).toEqual(view);
  });

  it('names the four reasons of an exchange that did not answer and the key the exchange refused, and nothing else', () => {
    expect(HELD_ORDER_REASONS).toEqual([
      'too_old',
      'owner_decides',
      'exchange_failures',
      'unwatched',
      'key_rejected',
    ]);
    for (const reason of HELD_ORDER_REASONS) {
      expect(heldOrderViewSchema.parse({ ...view, reason }).reason).toBe(reason);
    }
    expect(heldReasonSchema.safeParse('invalid_credentials').success).toBe(false);
  });

  it('always says why: a row without a reason is not a view', () => {
    const { reason: _reason, ...without } = view;
    expect(heldOrderViewSchema.safeParse(without).success).toBe(false);
  });

  it.each([
    ['an amount', { requestedQuoteQuantity: '100' }],
    ["the exchange's id of the account", { accountExchangeUid: '123' }],
    ["the exchange's own text", { error: 'x' }],
  ])('refuses %s', (_name, extra) => {
    expect(heldOrderViewSchema.safeParse({ ...view, ...extra }).success).toBe(false);
  });
});
