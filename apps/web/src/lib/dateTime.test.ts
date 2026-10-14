import { describe, expect, it } from 'vitest';
import { isDayField, startOfDayIso } from './dateTime.js';

describe('isDayField', () => {
  it('accepts a real day', () => {
    expect(isDayField('2026-10-14')).toBe(true);
    expect(isDayField('2028-02-29')).toBe(true);
  });

  it('accepts a year below 100 - a real year, not 19xx - and refuses year 0', () => {
    expect(isDayField('0050-01-01')).toBe(true);
    expect(isDayField('0001-01-01')).toBe(true);
    expect(isDayField('0000-01-01')).toBe(false);
  });

  it('refuses a day that does not exist, and anything that is not a date field value', () => {
    for (const wrong of [
      '',
      '2026-02-30',
      '2027-02-29',
      '2026-13-01',
      '2026-00-10',
      '2026-10-32',
      '2026-1-5',
      '14/10/2026',
      '2026-10-14T00:00:00Z',
      ' 2026-10-14',
      'tomorrow',
    ]) {
      expect(isDayField(wrong), wrong).toBe(false);
    }
  });
});

describe('startOfDayIso', () => {
  it("is the start of the day in the viewer's own time zone", () => {
    expect(startOfDayIso('2026-10-14')).toBe(new Date(2026, 9, 14).toISOString());
  });

  it('can be the start of the day after, so a last day is included whole', () => {
    expect(startOfDayIso('2026-10-14', 1)).toBe(new Date(2026, 9, 15).toISOString());
    expect(startOfDayIso('2026-12-31', 1)).toBe(new Date(2027, 0, 1).toISOString());
    expect(startOfDayIso('2028-02-28', 1)).toBe(new Date(2028, 1, 29).toISOString());
  });

  it('keeps a year below 100 as that year', () => {
    // Not 1950: the year is that year (the day's own midnight may fall on the day before in UTC).
    expect(startOfDayIso('0050-06-15')).toMatch(/^0050-06-1[45]T/);
    expect(startOfDayIso('0050-06-15', 1)).toMatch(/^0050-06-1[56]T/);
  });

  it('names no moment for the day after the last year the API can read', () => {
    expect(startOfDayIso('9999-12-31')).toBe(new Date(9999, 11, 31).toISOString());
    // Year 10000 is written with a sign, which is no moment the API reads: no bound at all.
    expect(startOfDayIso('9999-12-31', 1)).toBeNull();
  });

  it('gives nothing for a day that is not one', () => {
    expect(startOfDayIso('2026-02-30')).toBeNull();
    expect(startOfDayIso('')).toBeNull();
    expect(startOfDayIso('soon', 1)).toBeNull();
  });
});
