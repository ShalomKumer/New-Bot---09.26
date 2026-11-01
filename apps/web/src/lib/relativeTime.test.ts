import { describe, expect, it } from 'vitest';
import { timeAgo } from './relativeTime.js';

const NOW = new Date('2026-10-12T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('timeAgo', () => {
  it('says "now" for under a minute, and for a clock that runs ahead', () => {
    expect(timeAgo(ago(0), NOW)).toBe('עכשיו');
    expect(timeAgo(ago(59_999), NOW)).toBe('עכשיו');
    expect(timeAgo(ago(-5 * MINUTE), NOW)).toBe('עכשיו');
  });

  it('counts minutes, hours and days, rounding down', () => {
    expect(timeAgo(ago(MINUTE), NOW)).toBe('לפני דקה');
    expect(timeAgo(ago(5 * MINUTE + 59_000), NOW)).toBe('לפני 5 דקות');
    expect(timeAgo(ago(59 * MINUTE), NOW)).toBe('לפני 59 דקות');
    expect(timeAgo(ago(HOUR), NOW)).toBe('לפני שעה');
    expect(timeAgo(ago(3 * HOUR + 30 * MINUTE), NOW)).toBe('לפני 3 שעות');
    expect(timeAgo(ago(DAY), NOW)).toBe('אתמול');
    expect(timeAgo(ago(10 * DAY), NOW)).toBe('לפני 10 ימים');
  });

  it('uses the words for one and for two, never the digit of a count in brackets', () => {
    expect(timeAgo(ago(2 * MINUTE), NOW)).toBe('לפני שתי דקות');
    expect(timeAgo(ago(2 * HOUR + 59 * MINUTE), NOW)).toBe('לפני שעתיים');
    expect(timeAgo(ago(2 * DAY), NOW)).toBe('שלשום');
    expect(timeAgo(ago(3 * DAY), NOW)).toBe('לפני 3 ימים');
    for (const age of [MINUTE, 2 * MINUTE, HOUR, 2 * HOUR, DAY, 2 * DAY, 30 * DAY]) {
      expect(timeAgo(ago(age), NOW)).not.toMatch(/\(\d+\)/);
    }
  });

  it('gives nothing for a date that is not one', () => {
    expect(timeAgo('not a date', NOW)).toBe('');
  });
});
