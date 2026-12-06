import { describe, expect, it } from 'vitest';
import { digitsForCoin, QUANTITY_DIGITS } from './coinDigits.js';
import { formatAmount, isAmountText } from './displayAmount.js';

describe('formatAmount: rounding a decimal string for display', () => {
  it('rounds half away from zero, on the digits of the text and never through a float', () => {
    expect(formatAmount('12.345', 2)?.text).toBe('12.35');
    expect(formatAmount('12.344999999999999999', 2)?.text).toBe('12.34');
    expect(formatAmount('-12.345', 2)).toMatchObject({ text: '12.35', sign: 'negative' });
    // A value a float cannot hold: 18 digits after the point survive the rounding exactly.
    expect(formatAmount('0.100000000000000001', 18)?.text).toBe('0.100000000000000001');
    expect(formatAmount('123456789012345678.995', 2)?.text).toBe('123,456,789,012,345,679.00');
  });

  it('writes every digit that is asked for, so money lines up (2 is 2.00)', () => {
    expect(formatAmount('2', 2)?.text).toBe('2.00');
    expect(formatAmount('2.5', 2)?.text).toBe('2.50');
    expect(formatAmount('7', 0)?.text).toBe('7');
    expect(formatAmount('7.5', 0)?.text).toBe('8');
  });

  it('groups the whole part by thousands and leaves the fraction alone', () => {
    expect(formatAmount('1234567.891', 2)?.text).toBe('1,234,567.89');
    expect(formatAmount('999.999', 2)?.text).toBe('1,000.00');
    expect(formatAmount('1000', 2)?.text).toBe('1,000.00');
  });

  it('keeps the sign of the TRUE value apart from the text: a gain, a loss and zero', () => {
    expect(formatAmount('3.2', 2)).toEqual({
      text: '3.20',
      sign: 'positive',
      belowLastDigit: false,
    });
    expect(formatAmount('-3.2', 2)).toEqual({
      text: '3.20',
      sign: 'negative',
      belowLastDigit: false,
    });
    expect(formatAmount('0', 2)).toEqual({ text: '0.00', sign: 'zero', belowLastDigit: false });
    expect(formatAmount('0.00', 2)?.sign).toBe('zero');
    // "-0" is zero, not a loss.
    expect(formatAmount('-0', 2)?.sign).toBe('zero');
    expect(formatAmount('-0.000', 2)?.sign).toBe('zero');
  });

  it('never shows a small amount as nothing: it says it is below the last digit, with its sign', () => {
    expect(formatAmount('0.004', 2)).toEqual({
      text: '0.01',
      sign: 'positive',
      belowLastDigit: true,
    });
    expect(formatAmount('-0.004', 2)).toEqual({
      text: '0.01',
      sign: 'negative',
      belowLastDigit: true,
    });
    expect(formatAmount('0.00000000001', 8)).toEqual({
      text: '0.00000001',
      sign: 'positive',
      belowLastDigit: true,
    });
    expect(formatAmount('0.4', 0)).toEqual({ text: '1', sign: 'positive', belowLastDigit: true });
    // Exactly the last digit is not "below" it, and a value that rounds up to it is a plain rounding.
    expect(formatAmount('0.01', 2)?.belowLastDigit).toBe(false);
    expect(formatAmount('0.005', 2)).toEqual({
      text: '0.01',
      sign: 'positive',
      belowLastDigit: false,
    });
  });

  it('trims the zeros at the end of a quantity, and only when asked', () => {
    expect(formatAmount('0.01500000', 8, { trim: true })?.text).toBe('0.015');
    expect(formatAmount('2.00000000', 8, { trim: true })?.text).toBe('2');
    expect(formatAmount('0', 8, { trim: true })?.text).toBe('0');
    expect(formatAmount('0.015', 8)?.text).toBe('0.01500000');
  });

  it.each([
    '',
    ' ',
    'abc',
    '1e3',
    '.5',
    '5.',
    '01',
    '+1',
    '1,5',
    '--1',
    '1 2',
    '1.2.3',
    '-',
    'NaN',
    'Infinity',
    '٣',
    `1${'0'.repeat(80)}`,
  ])('refuses text that is not an amount (%j) instead of guessing a number', (value) => {
    expect(formatAmount(value, 2)).toBeNull();
    expect(isAmountText(value)).toBe(false);
  });

  it('refuses digits it cannot show', () => {
    expect(formatAmount('1', -1)).toBeNull();
    expect(formatAmount('1', 19)).toBeNull();
    expect(formatAmount('1', 2.5)).toBeNull();
    expect(formatAmount('1', Number.NaN)).toBeNull();
  });

  it('recognises an amount as the API writes it, signed or not', () => {
    expect(isAmountText('0')).toBe(true);
    expect(isAmountText('-3.2')).toBe(true);
    expect(isAmountText('123.456000')).toBe(true);
    expect(isAmountText(3.2)).toBe(false);
    expect(isAmountText(null)).toBe(false);
  });
});

describe('digitsForCoin', () => {
  it('shows the coins worth a dollar to the cent and every other coin to the exchange’s own eight digits', () => {
    expect(digitsForCoin('USDT')).toBe(2);
    expect(digitsForCoin('USDC')).toBe(2);
    expect(digitsForCoin('BTC')).toBe(QUANTITY_DIGITS);
    expect(digitsForCoin('ETH')).toBe(8);
    expect(digitsForCoin('usdt')).toBe(8);
  });
});
