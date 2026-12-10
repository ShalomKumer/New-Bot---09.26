import { describe, expect, it } from 'vitest';
import { problemEndedLetter, problemStartedLetter } from './problem-letters.js';
import { HEAVY_LOOKS_PER_HOUR } from '../../admin-looks/admin-looks.constants.js';
import { sentenceOf, titleOf } from './problem-words.js';

const admin = { email: 'admin@example.test', displayName: 'מנהל' };
const AT = new Date('2027-01-10T12:00:00Z');

describe('the words of a silent loop', () => {
  it('say, for the daily copy, what the user approved on 2026-12-10: in hours', () => {
    const problem = { kind: 'loop_silent', loop: 'backup' } as const;
    expect(titleOf(problem)).toBe('עותק הגיבוי לא נוצר');
    expect(sentenceOf(problem)).toBe('לא נוצר עותק של מסד הנתונים כבר יותר מ-26 שעות.');
  });

  it('say, for the loops that pass all the time, what they said before: in minutes', () => {
    expect(sentenceOf({ kind: 'loop_silent', loop: 'engine' })).toBe(
      'התהליך ששולח את הפקודות לבורסה לא סיים סבב יותר מ-5 דקות.',
    );
    expect(sentenceOf({ kind: 'loop_silent', loop: 'mail' })).toBe(
      'תור המיילים לא סיים סבב יותר מ-15 דקות.',
    );
  });

  it('make the same two letters as every other problem: no button, no Or, the name in the subject', () => {
    const problem = { kind: 'loop_silent', loop: 'backup' } as const;
    const started = problemStartedLetter(admin, problem, AT);
    expect(started.subject).toBe('תקלה באתר: עותק הגיבוי לא נוצר');
    expect(started.or).toBeNull();
    expect(problemEndedLetter(admin, problem, AT).subject).toBe('התקלה נגמרה: עותק הגיבוי לא נוצר');
  });
});

describe('the words of the admin looks alarm, as approved on 2026-12-10', () => {
  const alarm = { kind: 'admin_looks_heavy', count: 73 } as const;
  const everyLine = (letter: ReturnType<typeof problemStartedLetter>): string =>
    JSON.stringify([letter.subject, letter.preheader, letter.heading, letter.lines, letter.after]);

  it('name the count and the limit the site expects, and no person', () => {
    expect(titleOf(alarm)).toBe('צפיות רבות בנתוני אנשים');
    expect(sentenceOf(alarm)).toBe(
      `בשעה האחרונה חשבון מנהל אחד צפה בנתוני אנשים וביומן האבטחה 73 פעמים, יותר מ-${String(HEAVY_LOOKS_PER_HOUR)} הפעמים שהאתר מצפה להן.`,
    );
    expect(sentenceOf(alarm)).toContain('יותר מ-60 הפעמים');
  });

  it('start with a security alarm, with the advice after it, no Or and no button', () => {
    const letter = problemStartedLetter(admin, alarm, AT);
    expect(letter.subject).toBe('התראת אבטחה: צפיות רבות בנתוני אנשים');
    expect(letter.or).toBeNull();
    expect(JSON.stringify(letter.after)).toContain(
      'אם הצפיות האלה לא שלך, כדאי להחליף סיסמה ולסיים את כל החיבורים בעמוד החשבון. ביומן האבטחה רואים איזה חשבון צפה ובמה.',
    );
    expect(JSON.stringify(letter.after)).not.toContain('מייל נוסף יישלח');
  });

  it('end with its own subject and sentence, no Or, and without the line about orders', () => {
    const letter = problemEndedLetter(admin, alarm, AT);
    expect(letter.subject).toBe('ההתראה נגמרה: צפיות רבות בנתוני אנשים');
    expect(letter.preheader).toBe('מספר הצפיות בשעה האחרונה חזר לרגיל.');
    expect(JSON.stringify(letter.lines)).toContain('מספר הצפיות בשעה האחרונה חזר לרגיל.');
    expect(letter.or).toBeNull();
    expect(letter.after).toBeUndefined();
    expect(everyLine(letter)).not.toContain('פקודות');
  });

  it('leave the letters of the faults as they were: the ending still has calm Or and the line about orders', () => {
    const fault = { kind: 'loop_silent', loop: 'engine' } as const;
    const ended = problemEndedLetter(admin, fault, AT);
    expect(ended.or).toBe('calm');
    expect(JSON.stringify(ended.after)).toContain('אם התקלה נגעה בפקודות');
    expect(problemStartedLetter(admin, fault, AT).subject).toBe('תקלה באתר: הפקודות לא מתקדמות');
  });

  it('never carry an address or an id: the problem holds a count only', () => {
    const text =
      everyLine(problemStartedLetter(admin, alarm, AT)) +
      everyLine(problemEndedLetter(admin, alarm, AT));
    expect(text).not.toContain('@');
    expect(text).not.toMatch(/[0-9a-f]{24}/);
  });
});
