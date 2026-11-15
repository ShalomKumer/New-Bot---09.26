import { describe, expect, it } from 'vitest';
import { versionDateLabel } from './versionDate.js';

describe('versionDateLabel', () => {
  it('writes the day, the month in Hebrew and the year', () => {
    expect(versionDateLabel('2026-10-10')).toBe('10 באוקטובר 2026');
    expect(versionDateLabel('2026-10-15')).toBe('15 באוקטובר 2026');
  });

  it('is the same calendar day whatever the time zone of the machine (the first and the last day of a year)', () => {
    expect(versionDateLabel('2026-01-01')).toBe('1 בינואר 2026');
    expect(versionDateLabel('2026-12-31')).toBe('31 בדצמבר 2026');
  });
});
