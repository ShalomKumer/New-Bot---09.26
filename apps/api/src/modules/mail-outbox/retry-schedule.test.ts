import { describe, expect, it } from 'vitest';
import { MAIL_GIVE_UP_AFTER_MS } from './outbox.constants.js';
import { isTooOld, retryDelayMs } from './retry-schedule.js';

const MINUTE = 60_000;

describe('retryDelayMs', () => {
  it('waits a minute after the first failed try and doubles after each one', () => {
    expect([1, 2, 3, 4, 5].map(retryDelayMs)).toEqual([
      MINUTE,
      2 * MINUTE,
      4 * MINUTE,
      8 * MINUTE,
      16 * MINUTE,
    ]);
  });

  it('never waits more than an hour, however many tries there were', () => {
    expect(retryDelayMs(7)).toBe(60 * MINUTE);
    expect(retryDelayMs(40)).toBe(60 * MINUTE);
    expect(retryDelayMs(10_000)).toBe(60 * MINUTE);
  });

  it('treats a count below one as the first try', () => {
    expect(retryDelayMs(0)).toBe(MINUTE);
  });
});

describe('isTooOld', () => {
  const event = new Date('2026-12-01T10:00:00Z');

  it('is false up to the last moment of the day and true from it on', () => {
    expect(isTooOld(event, new Date(event.getTime() + MAIL_GIVE_UP_AFTER_MS - 1))).toBe(false);
    expect(isTooOld(event, new Date(event.getTime() + MAIL_GIVE_UP_AFTER_MS))).toBe(true);
  });

  it('is false for an event that is not past yet (a clock a little behind)', () => {
    expect(isTooOld(event, new Date(event.getTime() - 5_000))).toBe(false);
  });
});
