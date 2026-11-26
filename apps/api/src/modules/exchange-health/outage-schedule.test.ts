import { describe, expect, it } from 'vitest';
import {
  DOWN_CHECK_EVERY_MS,
  DOWN_SLOW_AFTER_MS,
  DOWN_SLOW_CHECK_EVERY_MS,
  OUTAGE_RETRY_DELAYS_MS,
  OUTAGE_TRIES,
} from '../engine/engine.constants.js';
import { nextSeriesStep } from './outage-schedule.js';

const NOW = new Date('2026-06-01T12:00:00Z');
const at = (ms: number): Date => new Date(NOW.getTime() + ms);

describe('the series of tries', () => {
  it('is ten tries in about eight minutes', () => {
    expect(OUTAGE_TRIES).toBe(10);
    const whole = OUTAGE_RETRY_DELAYS_MS.reduce((sum, wait) => sum + wait, 0);
    expect(whole).toBeGreaterThanOrEqual(7 * 60_000);
    expect(whole).toBeLessThanOrEqual(9 * 60_000);
  });

  it('waits the next wait after each failed try, while there are tries left', () => {
    for (let tries = 1; tries < OUTAGE_TRIES; tries += 1) {
      expect(nextSeriesStep({ tries, downSince: undefined, now: NOW })).toEqual({
        state: 'retrying',
        nextTryAt: at(OUTAGE_RETRY_DELAYS_MS[tries - 1]!),
      });
    }
  });

  it('is down at the tenth failed try, and not before', () => {
    expect(nextSeriesStep({ tries: 9, downSince: undefined, now: NOW }).state).toBe('retrying');
    expect(nextSeriesStep({ tries: 10, downSince: undefined, now: NOW })).toEqual({
      state: 'down',
      downSince: NOW,
      nextTryAt: at(DOWN_CHECK_EVERY_MS),
    });
  });

  it('stays down, and keeps the moment it went down', () => {
    const since = at(-90_000);

    expect(nextSeriesStep({ tries: 12, downSince: since, now: NOW })).toEqual({
      state: 'down',
      downSince: since,
      nextTryAt: at(DOWN_CHECK_EVERY_MS),
    });
  });

  it('checks every minute for the first hour and every five minutes after it', () => {
    const justUnder = at(-(DOWN_SLOW_AFTER_MS - 1));
    const exactly = at(-DOWN_SLOW_AFTER_MS);

    expect(nextSeriesStep({ tries: 20, downSince: justUnder, now: NOW }).nextTryAt).toEqual(
      at(DOWN_CHECK_EVERY_MS),
    );
    expect(nextSeriesStep({ tries: 80, downSince: exactly, now: NOW }).nextTryAt).toEqual(
      at(DOWN_SLOW_CHECK_EVERY_MS),
    );
  });

  it('keeps a wait the exchange asked for, when it is longer than its own', () => {
    expect(
      nextSeriesStep({ tries: 1, downSince: undefined, retryAfterMs: 40_000, now: NOW }),
    ).toEqual({ state: 'retrying', nextTryAt: at(40_000) });
  });

  it('keeps its own wait when the one asked for is shorter', () => {
    expect(
      nextSeriesStep({ tries: 4, downSince: undefined, retryAfterMs: 1_000, now: NOW }).nextTryAt,
    ).toEqual(at(OUTAGE_RETRY_DELAYS_MS[3]!));
  });

  it('is down at once for a ban longer than the rest of the series: the ten tries could not happen in time', () => {
    const rest = OUTAGE_RETRY_DELAYS_MS.reduce((sum, wait) => sum + wait, 0);

    expect(
      nextSeriesStep({ tries: 1, downSince: undefined, retryAfterMs: rest, now: NOW }).state,
    ).toBe('retrying');
    expect(
      nextSeriesStep({ tries: 1, downSince: undefined, retryAfterMs: rest + 1_000, now: NOW }),
    ).toEqual({
      state: 'down',
      downSince: NOW,
      nextTryAt: at(rest + 1_000),
    });
  });

  it('never checks a down market sooner than a ban allows', () => {
    const threeDays = 3 * 24 * 60 * 60_000;

    expect(
      nextSeriesStep({ tries: 11, downSince: at(-1_000), retryAfterMs: threeDays, now: NOW })
        .nextTryAt,
    ).toEqual(at(threeDays));
  });
});
