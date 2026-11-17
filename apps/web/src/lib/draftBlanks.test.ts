import { describe, expect, it } from 'vitest';
import { hasDraftBlank, splitDraftBlanks } from './draftBlanks.js';

const joined = (text: string) =>
  splitDraftBlanks(text)
    .map((part) => part.text)
    .join('');

describe('splitDraftBlanks', () => {
  it('leaves a text with no blank as one plain part', () => {
    expect(splitDraftBlanks('אין כאן חסר')).toEqual([{ blank: false, text: 'אין כאן חסר' }]);
  });

  it('marks a blank in the middle, and keeps its brackets', () => {
    expect(splitDraftBlanks('האתר מופעל על ידי [שם המפעיל - למילוי], יחיד.')).toEqual([
      { blank: false, text: 'האתר מופעל על ידי ' },
      { blank: true, text: '[שם המפעיל - למילוי]' },
      { blank: false, text: ', יחיד.' },
    ]);
  });

  it('marks several blanks in one text, and the ones at the very start and the very end', () => {
    expect(splitDraftBlanks('[א] ו-[ב]')).toEqual([
      { blank: true, text: '[א]' },
      { blank: false, text: ' ו-' },
      { blank: true, text: '[ב]' },
    ]);
  });

  it('marks a whole note to the lawyer as one blank', () => {
    const note = '[הערה לעורך הדין: לבדוק אם נדרש רישיון.]';

    expect(splitDraftBlanks(note)).toEqual([{ blank: true, text: note }]);
  });

  it('treats an unclosed bracket, or a closing one on its own, as plain letters', () => {
    expect(splitDraftBlanks('פתוח [ בלי סגירה')).toEqual([
      { blank: false, text: 'פתוח [ בלי סגירה' },
    ]);
    expect(splitDraftBlanks('סוגר ] לבד')).toEqual([{ blank: false, text: 'סוגר ] לבד' }]);
  });

  it('does not nest: the inner pair is the blank, and the stray bracket before it is plain', () => {
    expect(splitDraftBlanks('[א [ב] ג]')).toEqual([
      { blank: false, text: '[א ' },
      { blank: true, text: '[ב]' },
      { blank: false, text: ' ג]' },
    ]);
  });

  it('gives back an empty list for an empty text, and an empty pair of brackets is a blank to fill', () => {
    expect(splitDraftBlanks('')).toEqual([]);
    expect(splitDraftBlanks('[]')).toEqual([{ blank: true, text: '[]' }]);
  });

  it('never changes a word: joining the parts gives back the text', () => {
    for (const text of ['', 'רגיל', '[א]', 'א [ב] ג [ד] ה', 'פתוח [ ואז [סגור] ]', '] [']) {
      expect(joined(text)).toBe(text);
    }
  });
});

describe('hasDraftBlank', () => {
  it('is true only when a closed pair of brackets is in the text', () => {
    expect(hasDraftBlank('עד [תאריך - למילוי].')).toBe(true);
    expect(hasDraftBlank('אין חסר')).toBe(false);
    expect(hasDraftBlank('סוגר [ פתוח')).toBe(false);
  });

  it('gives the same answer twice in a row (a global pattern keeps its place between calls)', () => {
    expect(hasDraftBlank('[א]')).toBe(true);
    expect(hasDraftBlank('[א]')).toBe(true);
  });
});
