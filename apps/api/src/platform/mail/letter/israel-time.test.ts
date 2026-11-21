import { describe, expect, it } from 'vitest';
import { israelTime, timeLineOf } from './israel-time.js';

describe('israelTime', () => {
  it.each([
    ['an ordinary afternoon (winter time, UTC+2)', '2026-11-02T12:32:00Z', '2 בנובמבר 2026, 14:32'],
    [
      'midnight is 00:00 of the next day, not 24:00',
      '2026-11-02T22:00:00Z',
      '3 בנובמבר 2026, 00:00',
    ],
    ['before summer time ends (UTC+3)', '2026-10-24T22:30:00Z', '25 באוקטובר 2026, 01:30'],
    ['after summer time ends (UTC+2)', '2026-10-25T00:30:00Z', '25 באוקטובר 2026, 02:30'],
    ['before summer time begins (UTC+2)', '2026-03-26T23:59:00Z', '27 במרץ 2026, 01:59'],
    ['after summer time begins (UTC+3)', '2026-03-27T00:30:00Z', '27 במרץ 2026, 03:30'],
  ])('%s', (_case, utc, shown) => {
    expect(israelTime(new Date(utc))).toBe(shown);
  });

  it('carries no invisible direction mark and not the formatter\'s own word "בשעה"', () => {
    const shown = israelTime(new Date('2026-11-02T12:32:00Z'));
    expect(shown).not.toMatch(/[‎‏؜‪-‮⁦-⁩]/);
    expect(shown).not.toContain('בשעה');
  });
});

describe('timeLineOf', () => {
  const at = new Date('2026-11-02T12:32:00Z');

  it('says until when a link works, labelled Israel time', () => {
    expect(timeLineOf({ kind: 'until', at })).toBe(
      'הקישור תקף עד 2 בנובמבר 2026, 14:32 (שעון ישראל)',
    );
  });

  it('says when a thing happened, with the verb of the mail', () => {
    expect(timeLineOf({ kind: 'done', verb: 'הוחלפה', at })).toBe(
      'הוחלפה ב-2 בנובמבר 2026, 14:32 (שעון ישראל)',
    );
  });
});
