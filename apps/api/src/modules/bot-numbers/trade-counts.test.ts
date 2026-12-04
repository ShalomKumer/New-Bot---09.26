import { describe, expect, it } from 'vitest';
import type { OrderStatus } from '@app/shared';
import { NO_TRADES, tradeCountsOf, type StatusCount } from './trade-counts.js';

const row = (status: OrderStatus, side: 'buy' | 'sell', count: number): StatusCount => ({
  status,
  side,
  count,
});

describe('tradeCountsOf', () => {
  it('is all zeros for a bot with no orders', () => {
    expect(tradeCountsOf([])).toEqual(NO_TRADES);
  });

  it('counts a confirmed order as a buy or a sell, a partly filled one too', () => {
    expect(
      tradeCountsOf([
        row('filled', 'buy', 3),
        row('partially_filled', 'buy', 1),
        row('filled', 'sell', 2),
        row('partially_filled', 'sell', 1),
      ]),
    ).toEqual({ ...NO_TRADES, confirmedBuys: 4, confirmedSells: 3 });
  });

  it('keeps an unconfirmed order as a category of its own: it may have traded, so it is never "did not trade"', () => {
    const counts = tradeCountsOf([row('unconfirmed', 'buy', 2), row('unconfirmed', 'sell', 1)]);

    expect(counts).toEqual({ ...NO_TRADES, unconfirmed: 3 });
    expect(counts.didNotTrade).toBe(0);
  });

  it('counts what was refused, never sent or skipped as nothing traded, and the rest as waiting', () => {
    expect(
      tradeCountsOf([
        row('rejected', 'buy', 1),
        row('failed', 'buy', 2),
        row('skipped', 'sell', 4),
        row('pending', 'buy', 1),
        row('submitted', 'sell', 1),
        row('held', 'buy', 2),
      ]),
    ).toEqual({ ...NO_TRADES, didNotTrade: 7, waiting: 4 });
  });

  it('puts every status somewhere: nothing is dropped', () => {
    const all: OrderStatus[] = [
      'pending',
      'submitted',
      'held',
      'filled',
      'partially_filled',
      'rejected',
      'failed',
      'skipped',
      'unconfirmed',
    ];
    const counts = tradeCountsOf(all.map((status) => row(status, 'buy', 1)));

    expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBe(all.length);
  });
});
