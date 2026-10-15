import { describe, expect, it } from 'vitest';
import { PRICE_WORDS, PROMISES } from './words.js';

describe('the rules for public words', () => {
  it.each([
    'בחינם',
    'חינם',
    'ללא עלות',
    'עלות החיבור',
    'דמי ניהול',
    'עמלות מסחר',
    'התשלום הוא חודשי',
    'מנוי שנתי',
    'המחיר נמוך',
    '100 ₪',
    '$10',
  ])('names a price: %s', (text) => {
    expect(text).toMatch(PRICE_WORDS);
  });

  it.each([
    'מחירי נכסים דיגיטליים משתנים',
    'ההפסד עלול לעלות על הסכום שהפקדתם',
    'עלולים להפסיד את כל הסכום',
    'האתר שומר מפתח מוצפן',
  ])('does not mistake it for a price: %s', (text) => {
    expect(text).not.toMatch(PRICE_WORDS);
  });

  it('flags a promise and a percent', () => {
    expect('רווח בטוח').toMatch(PROMISES);
    expect('תשואה של 5%').toMatch(PROMISES);
    expect('אין התחייבות לתוצאה').not.toMatch(PROMISES);
  });
});
