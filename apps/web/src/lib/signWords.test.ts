import { describe, expect, it } from 'vitest';
import { signWords } from './signWords.js';

describe('signWords', () => {
  it('says conversations, not replies: the API counts conversations', () => {
    expect(signWords('person', 1)).toBe('פנייה אחת עם תשובה חדשה');
    expect(signWords('person', 3)).toBe('3 פניות עם תשובה חדשה');
  });

  it('says that the operator’s conversations wait for the support', () => {
    expect(signWords('operator', 1)).toBe('פנייה אחת ממתינה לתשובה שלכם');
    expect(signWords('operator', 12)).toBe('12 פניות ממתינות לתשובה שלכם');
  });
});
