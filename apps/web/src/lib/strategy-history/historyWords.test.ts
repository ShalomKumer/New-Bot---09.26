import { describe, expect, it } from 'vitest';
import { PROMISES } from '../../test/words.js';
import * as words from './historyWords.js';

describe('the words of a strategy history', () => {
  const sentences = [
    ...Object.values(words).flatMap((value) => (typeof value === 'string' ? [value] : [])),
    words.shownCount(1, 1),
    words.shownCount(20, 45),
  ];

  it('has sentences to scan', () => {
    expect(sentences.length).toBeGreaterThan(10);
  });

  it('claims no percent, no gain, no loss and no promise: the history is facts only (H1, rule 26)', () => {
    for (const sentence of sentences) {
      expect(sentence).not.toContain('%');
      expect(sentence).not.toMatch(/אחוז|רווח|הרוויח|מרוויח|תשואה|הפסד|הפסיד|מפסיד/);
      expect(sentence).not.toMatch(PROMISES);
    }
  });

  it('says that a past result says nothing about a future one, on the section in every state', () => {
    expect(words.HISTORY_FACTS).toMatch(/אינה אומרת דבר על העתיד/);
    expect(words.HISTORY_FACTS).toMatch(/עובדות/);
  });

  it("says the price is the alert's and not a fill", () => {
    expect(words.HISTORY_PRICE_NOTE).toMatch(/הגיע עם האיתות/);
    expect(words.HISTORY_PRICE_NOTE).toMatch(/לא המחיר שבו בוצעה/);
  });
});
