import { describe, expect, it } from 'vitest';
import { problemEndedLetter, problemStartedLetter } from './problem-letters.js';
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
