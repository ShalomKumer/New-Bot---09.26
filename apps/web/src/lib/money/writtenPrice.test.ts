import { describe, expect, it } from 'vitest';
import { formatWrittenPrice } from './writtenPrice.js';

describe('formatWrittenPrice', () => {
  it('groups the thousands and keeps every decimal as written', () => {
    expect(formatWrittenPrice('45000.5')).toBe('45,000.5');
    expect(formatWrittenPrice('1234567.891')).toBe('1,234,567.891');
    expect(formatWrittenPrice('999')).toBe('999');
    expect(formatWrittenPrice('1000')).toBe('1,000');
  });

  it('never rounds a price under a cent, and keeps trailing zeros', () => {
    expect(formatWrittenPrice('0.00001234')).toBe('0.00001234');
    expect(formatWrittenPrice('0.0000000001')).toBe('0.0000000001');
    expect(formatWrittenPrice('45000.50')).toBe('45,000.50');
    expect(formatWrittenPrice('0')).toBe('0');
  });

  it('does not lose a digit of a price longer than a number can hold', () => {
    expect(formatWrittenPrice('12345678901234567890.123456789012345')).toBe(
      '12,345,678,901,234,567,890.123456789012345',
    );
  });

  it('gives back what is not a plain decimal as it is', () => {
    for (const odd of ['', 'abc', '-5', '1e5', '1,000', '01', '.5', '5.']) {
      expect(formatWrittenPrice(odd)).toBe(odd);
    }
  });
});
