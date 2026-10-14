import { describe, expect, it } from 'vitest';
import { labelOr } from './labels.js';

describe('labelOr', () => {
  const labels = { a: 'אלף', b: '' } as const;

  it('gives the words of a key the table has', () => {
    expect(labelOr(labels, 'a')).toBe('אלף');
  });

  it('gives an empty word as it is, not the key', () => {
    expect(labelOr(labels, 'b')).toBe('');
  });

  it('gives a key the table does not have as it came', () => {
    expect(labelOr(labels, 'newer')).toBe('newer');
    expect(labelOr(labels, '')).toBe('');
  });

  it('does not take what every object inherits for words', () => {
    for (const inherited of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf']) {
      expect(labelOr(labels, inherited)).toBe(inherited);
    }
  });
});
