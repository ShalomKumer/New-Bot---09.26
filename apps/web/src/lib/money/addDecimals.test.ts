import { describe, expect, it } from 'vitest';
import { addDecimals } from './addDecimals.js';

describe('addDecimals', () => {
  it('adds exactly, where a float would not', () => {
    expect(addDecimals(['0.1', '0.2'])).toBe('0.3');
    expect(addDecimals(['0.1', '0.7', '0.0000001'])).toBe('0.8000001');
    expect(addDecimals(['9007199254740993', '1'])).toBe('9007199254740994');
  });

  it('keeps the longest fraction it was given, and none when there is none', () => {
    expect(addDecimals(['412.80', '140.1'])).toBe('552.90');
    expect(addDecimals(['2', '3'])).toBe('5');
    expect(addDecimals(['0.50', '0.50'])).toBe('1.00');
  });

  it('is 0 for nothing and the value itself for one', () => {
    expect(addDecimals([])).toBe('0');
    expect(addDecimals(['12.340'])).toBe('12.340');
  });

  it('handles a minus', () => {
    expect(addDecimals(['-1.5', '0.5'])).toBe('-1.0');
    expect(addDecimals(['1.5', '-2.25'])).toBe('-0.75');
    expect(addDecimals(['-0.5', '0.5'])).toBe('0.0');
  });

  it('does not guess: a value that is not a decimal makes the sum unknown', () => {
    expect(addDecimals(['1.5', 'abc'])).toBeNull();
    expect(addDecimals(['1e3'])).toBeNull();
    expect(addDecimals([''])).toBeNull();
    expect(addDecimals(['1,5'])).toBeNull();
    expect(addDecimals(['.5'])).toBeNull();
  });
});
