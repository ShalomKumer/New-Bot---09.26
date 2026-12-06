import { describe, expect, it } from 'vitest';
import { sampleTradeRow } from '../../test/fakeBotTradesClient.js';
import { hasNoFigures, showsEndMoment, tradeFiguresOf } from './tradeFacts.js';

describe('the figures of a trade row', () => {
  it('gives the quantity, the total and the average price of an order that traded, each with its coin', () => {
    expect(tradeFiguresOf(sampleTradeRow())).toEqual({
      quantity: { value: '100', asset: 'ADA' },
      total: { value: '45.5', asset: 'USDT' },
      averagePrice: { value: '0.455', asset: 'USDT' },
    });
  });

  it('gives figures for a part fill too', () => {
    expect(tradeFiguresOf(sampleTradeRow({ status: 'partially_filled' }))).not.toBeNull();
  });

  it('gives none for an order that did not trade, whatever the row holds', () => {
    for (const status of [
      'pending',
      'submitted',
      'held',
      'rejected',
      'failed',
      'skipped',
      'unconfirmed',
    ] as const) {
      expect(tradeFiguresOf(sampleTradeRow({ status }))).toBeNull();
    }
  });

  it('leaves out a figure whose coin was not recorded: an amount always names its own coin', () => {
    const figures = tradeFiguresOf(sampleTradeRow({ baseAsset: null }));

    expect(figures?.quantity).toBeNull();
    expect(figures?.total).toEqual({ value: '45.5', asset: 'USDT' });

    const noQuote = tradeFiguresOf(sampleTradeRow({ quoteAsset: null }));
    expect(noQuote?.total).toBeNull();
    expect(noQuote?.averagePrice).toBeNull();
    expect(noQuote?.quantity).toEqual({ value: '100', asset: 'ADA' });
  });

  it('leaves out a figure that was not recorded, and says when there is none at all', () => {
    const none = tradeFiguresOf(
      sampleTradeRow({ quantity: null, total: null, averagePrice: null }),
    );

    expect(none).toEqual({ quantity: null, total: null, averagePrice: null });
    expect(none !== null && hasNoFigures(none)).toBe(true);
    expect(hasNoFigures(tradeFiguresOf(sampleTradeRow())!)).toBe(false);
  });
});

describe('the moment an order ended', () => {
  const signalAt = '2026-11-30T21:59:00.000Z';

  it('is printed only when it is at least a minute after the signal: an order of an automatic bot ends in seconds', () => {
    expect(
      showsEndMoment(sampleTradeRow({ signalAt, completedAt: '2026-11-30T21:59:59.999Z' })),
    ).toBe(false);
    expect(
      showsEndMoment(sampleTradeRow({ signalAt, completedAt: '2026-11-30T22:00:00.000Z' })),
    ).toBe(true);
  });

  it('is not printed for an order that did not trade, or that has not ended', () => {
    expect(
      showsEndMoment(
        sampleTradeRow({ signalAt, status: 'rejected', completedAt: '2026-12-01T10:00:00.000Z' }),
      ),
    ).toBe(false);
    expect(showsEndMoment(sampleTradeRow({ signalAt, completedAt: null }))).toBe(false);
  });

  it('is not printed for a moment that cannot be read', () => {
    expect(showsEndMoment(sampleTradeRow({ signalAt, completedAt: 'not a date' }))).toBe(false);
  });
});
