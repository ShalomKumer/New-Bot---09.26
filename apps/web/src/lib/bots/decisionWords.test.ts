import { describe, expect, it } from 'vitest';
import { waitingSignWords } from './decisionWords.js';

describe('the words about what waits for a decision', () => {
  it('counts what waits in words, one and many', () => {
    expect(waitingSignWords(1)).toBe('פעולה אחת ממתינה להחלטתכם');
    expect(waitingSignWords(3)).toBe('3 פעולות ממתינות להחלטתכם');
  });

  it('promises neither a kind nor a time limit: an order that waits has none', () => {
    for (const words of [waitingSignWords(1), waitingSignWords(5)]) {
      expect(words).not.toMatch(/הצע|פג|אישור/);
    }
  });
});
