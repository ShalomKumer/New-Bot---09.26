import { describe, expect, it } from 'vitest';
import { BACKUP_LOCAL_HOUR, BACKUP_LOCAL_MINUTE } from '../backup.constants.js';
import { LOOP_SILENT_AFTER_MS } from '../../ops/ops.constants.js';
import { copyKeyFor, isCopyDue, latestSlotAtOrBefore } from './copy-due.js';

const at = (iso: string): Date => new Date(iso);
const HOUR = 3_600_000;

/** What the clock of Israel shows at an instant, as "YYYY-MM-DD HH:MM". */
const israelClock = (instant: Date): string =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jerusalem',
    hourCycle: 'h23',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(instant);

describe('the slot of the day', () => {
  it('is 03:30 Israel time: 01:30 UTC in winter and 00:30 UTC in summer', () => {
    expect(latestSlotAtOrBefore(at('2026-12-10T10:00:00Z')).toISOString()).toBe(
      '2026-12-10T01:30:00.000Z',
    );
    expect(latestSlotAtOrBefore(at('2027-07-15T12:00:00Z')).toISOString()).toBe(
      '2027-07-15T00:30:00.000Z',
    );
  });

  it('is the slot of today from 03:30 sharp, and the slot of yesterday until then', () => {
    expect(latestSlotAtOrBefore(at('2026-12-10T01:30:00Z')).toISOString()).toBe(
      '2026-12-10T01:30:00.000Z',
    );
    expect(latestSlotAtOrBefore(at('2026-12-10T01:29:59Z')).toISOString()).toBe(
      '2026-12-09T01:30:00.000Z',
    );
  });

  it('is on the Israeli date, not the UTC one: 23:30 UTC is already the next day in Israel', () => {
    // 2026-12-09 23:30 UTC is 01:30 on the 10th in Israel: still before that day's 03:30, so the latest slot is the one of the 9th.
    expect(latestSlotAtOrBefore(at('2026-12-09T23:30:00Z')).toISOString()).toBe(
      '2026-12-09T01:30:00.000Z',
    );
  });

  it('always shows 03:30 on the clock of Israel, on every day of the year, the two nights the clocks change included', () => {
    const wanted = `${String(BACKUP_LOCAL_HOUR).padStart(2, '0')}:${String(BACKUP_LOCAL_MINUTE).padStart(2, '0')}`;
    for (let day = 0; day < 366; day += 1) {
      const noon = new Date(Date.UTC(2027, 0, 1 + day, 12));
      const slot = latestSlotAtOrBefore(noon);
      expect(israelClock(slot).slice(-5), noon.toISOString()).toBe(wanted);
    }
  });

  it('is 23 hours after the one before on the night the clocks go forward and 25 on the night they go back, never 26', () => {
    const gap = (day: string): number => {
      const slot = latestSlotAtOrBefore(at(`${day}T12:00:00Z`));
      return slot.getTime() - latestSlotAtOrBefore(new Date(slot.getTime() - 1)).getTime();
    };
    expect(gap('2027-03-26') / HOUR).toBe(23);
    expect(gap('2027-10-31') / HOUR).toBe(25);
    expect(gap('2027-12-10') / HOUR).toBe(24);
    expect(25 * HOUR).toBeLessThan(LOOP_SILENT_AFTER_MS.backup);
  });
});

describe('whether a copy is due', () => {
  it('is due when there never was one', () => {
    expect(isCopyDue({ now: at('2026-12-10T10:00:00Z'), lastCopyAt: null })).toBe(true);
  });

  it('is not due until the next 03:30 after a copy of today, and due at it', () => {
    const last = at('2026-12-10T01:31:00Z');
    expect(isCopyDue({ now: at('2026-12-10T12:00:00Z'), lastCopyAt: last })).toBe(false);
    expect(isCopyDue({ now: at('2026-12-11T01:29:59Z'), lastCopyAt: last })).toBe(false);
    expect(isCopyDue({ now: at('2026-12-11T01:30:00Z'), lastCopyAt: last })).toBe(true);
  });

  it('is due as soon as the server is back after it was down over 03:30, and not again that day', () => {
    const last = at('2026-12-08T01:31:00Z');
    expect(isCopyDue({ now: at('2026-12-10T09:00:00Z'), lastCopyAt: last })).toBe(true);
    expect(
      isCopyDue({ now: at('2026-12-10T09:05:00Z'), lastCopyAt: at('2026-12-10T09:01:00Z') }),
    ).toBe(false);
    expect(
      isCopyDue({ now: at('2026-12-11T01:30:00Z'), lastCopyAt: at('2026-12-10T09:01:00Z') }),
    ).toBe(true);
  });

  it('is not made an hour early on the night the clocks go back, nor missed on the night they go forward', () => {
    // Clocks go back at 02:00 on 2027-10-31: 03:30 Israel is 01:30 UTC, and 00:30 UTC is only 02:30.
    const saturday = at('2027-10-30T00:31:00Z');
    expect(isCopyDue({ now: at('2027-10-31T00:30:00Z'), lastCopyAt: saturday })).toBe(false);
    expect(isCopyDue({ now: at('2027-10-31T01:30:00Z'), lastCopyAt: saturday })).toBe(true);
    // Clocks go forward at 02:00 on 2027-03-26: 03:30 Israel is 00:30 UTC that night.
    const thursday = at('2027-03-25T01:31:00Z');
    expect(isCopyDue({ now: at('2027-03-26T00:29:00Z'), lastCopyAt: thursday })).toBe(false);
    expect(isCopyDue({ now: at('2027-03-26T00:30:00Z'), lastCopyAt: thursday })).toBe(true);
  });
});

describe('the name of a copy', () => {
  it('carries its own moment, and nothing of the data', () => {
    expect(copyKeyFor(at('2026-12-10T01:30:45.123Z'))).toBe(
      'copies/2026/12/skm-20261210T013045Z.jsonl.gz.age',
    );
  });

  it('is different for two copies a second apart', () => {
    expect(copyKeyFor(at('2026-12-10T01:30:45Z'))).not.toBe(copyKeyFor(at('2026-12-10T01:30:46Z')));
  });
});
