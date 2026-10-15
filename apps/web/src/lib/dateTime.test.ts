import { describe, expect, it } from 'vitest';
import { useTimeZone } from '../test/timeZone.js';
import { isDayField, startOfDayIso } from './dateTime.js';

/**
 * A day becomes a moment in the viewer's own zone, so these tests run in several: CI is in UTC, where nothing
 * east or west of it is ever met. Pacific/Kiritimati is UTC+14, the furthest east there is.
 */
const ZONES = ['UTC', 'Asia/Jerusalem', 'America/Los_Angeles', 'Pacific/Kiritimati'] as const;
type Zone = (typeof ZONES)[number];

/**
 * The start of the day after 9999-12-31, as the API reads it. West of UTC (and in UTC) that midnight is already
 * year 10000: no moment to name. East of UTC it falls before the year is out in UTC, so it is one.
 */
const AFTER_THE_LAST_DAY: Record<Zone, string | null> = {
  UTC: null,
  'Asia/Jerusalem': '9999-12-31T22:00:00.000Z',
  'America/Los_Angeles': null,
  'Pacific/Kiritimati': '9999-12-31T10:00:00.000Z',
};

describe.each(ZONES)('in %s', (zone) => {
  useTimeZone(zone);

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

    it('names a moment for the day after the last year the API can read only where it is still that year', () => {
      expect(startOfDayIso('9999-12-31')).toBe(new Date(9999, 11, 31).toISOString());
      // Year 10000 is written with a sign, which is no moment the API reads: there, no bound at all.
      expect(startOfDayIso('9999-12-31', 1)).toBe(AFTER_THE_LAST_DAY[zone]);
    });

    it('gives nothing for a day that is not one', () => {
      expect(startOfDayIso('2026-02-30')).toBeNull();
      expect(startOfDayIso('')).toBeNull();
      expect(startOfDayIso('soon', 1)).toBeNull();
    });
  });
});

describe('startOfDayIso where the clocks jump at midnight', () => {
  // Egypt's summer time begins at 00:00 on 2026-04-24: that day has no midnight, and begins at 01:00.
  useTimeZone('Africa/Cairo');

  it('ends a day where the next one begins, not an hour into it', () => {
    expect(
      new Date(2026, 3, 24).getHours(),
      "2026-04-24 has a midnight in Africa/Cairo now: the zone's rules changed, pick another day without one",
    ).toBe(1);

    expect(startOfDayIso('2026-04-24')).toBe(new Date(2026, 3, 24).toISOString());
    expect(startOfDayIso('2026-04-24', 1)).toBe(new Date(2026, 3, 25).toISOString());
    expect(startOfDayIso('2026-04-24', 1)).toBe(startOfDayIso('2026-04-25'));
    expect(startOfDayIso('2026-04-23', 1)).toBe(startOfDayIso('2026-04-24'));
  });
});

describe('a day a zone skipped', () => {
  // Pacific/Kiritimati went from -10:00 to +14:00 at the end of 1994-12-30: 1994-12-31 never happened there.
  useTimeZone('Pacific/Kiritimati');

  it('is no day for the people there, and the day before ends where the next one begins', () => {
    expect(
      new Date(1994, 11, 31).getDate(),
      '1994-12-31 happened in Pacific/Kiritimati: the zone data changed, pick another skipped day',
    ).toBe(1);

    expect(isDayField('1994-12-31')).toBe(false);
    expect(startOfDayIso('1994-12-31')).toBeNull();
    expect(startOfDayIso('1994-12-30', 1)).toBe(startOfDayIso('1995-01-01'));
  });
});
