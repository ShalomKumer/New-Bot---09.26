import { describe, expect, it } from 'vitest';
import {
  DecimalError,
  addDecimal,
  addSignedDecimal,
  compareDecimal,
  divideDecimal,
  floorToDecimals,
  floorToStep,
  isDecimalString,
  isZero,
  normalizeDecimal,
  proportionOf,
  subtractDecimal,
} from './decimal.js';

describe('isDecimalString', () => {
  it('accepts plain unsigned decimals', () => {
    for (const value of [
      '0',
      '1',
      '10',
      '0.5',
      '0.00000001',
      '45000.50',
      '123456789012345678901234567890.1',
    ]) {
      expect(isDecimalString(value), value).toBe(true);
    }
  });

  it('refuses a sign, an exponent, a space, a bare dot, a separator, a leading zero and text', () => {
    for (const value of [
      '',
      '-1',
      '+1',
      '1e5',
      '1E-7',
      ' 1',
      '1 ',
      '.5',
      '5.',
      '1,5',
      '01',
      '00.5',
      '0x10',
      'NaN',
      'Infinity',
      '1.2.3',
    ]) {
      expect(isDecimalString(value), JSON.stringify(value)).toBe(false);
    }
  });

  it('refuses a value that is not a string, and an absurdly long one', () => {
    expect(isDecimalString(1.5 as unknown as string)).toBe(false);
    expect(isDecimalString(null as unknown as string)).toBe(false);
    expect(isDecimalString('1'.repeat(81))).toBe(false);
  });
});

describe('normalizeDecimal', () => {
  it('drops the zeros that carry no value, and nothing else', () => {
    expect(normalizeDecimal('0.50')).toBe('0.5');
    expect(normalizeDecimal('5.000')).toBe('5');
    expect(normalizeDecimal('0.00000000')).toBe('0');
    expect(normalizeDecimal('100')).toBe('100');
    expect(normalizeDecimal('100.0100')).toBe('100.01');
  });

  it('throws on something that is not a decimal', () => {
    expect(() => normalizeDecimal('1e5')).toThrow(DecimalError);
  });
});

describe('compareDecimal', () => {
  it('orders numbers of different lengths and scales', () => {
    expect(compareDecimal('1', '2')).toBe(-1);
    expect(compareDecimal('10', '9')).toBe(1);
    expect(compareDecimal('0.1', '0.09')).toBe(1);
    expect(compareDecimal('0.50', '0.5')).toBe(0);
    expect(compareDecimal('0', '0.000')).toBe(0);
    expect(compareDecimal('0.00000001', '0')).toBe(1);
    expect(compareDecimal('123456789012345678901234567890', '123456789012345678901234567891')).toBe(
      -1,
    );
  });

  it('throws on a value that is not a decimal', () => {
    expect(() => compareDecimal('1', 'x')).toThrow(DecimalError);
  });
});

describe('isZero', () => {
  it('is true for every spelling of zero only', () => {
    expect(isZero('0')).toBe(true);
    expect(isZero('0.00000000')).toBe(true);
    expect(isZero('0.00000001')).toBe(false);
  });
});

describe('addDecimal', () => {
  it('adds exactly, where a float would not', () => {
    expect(addDecimal('0.1', '0.2')).toBe('0.3');
    expect(addDecimal('0.00000001', '0.00000002')).toBe('0.00000003');
    expect(addDecimal('999999999999999999.99999999', '0.00000001')).toBe('1000000000000000000');
  });

  it('keeps the scale of the longer one and drops the zeros that carry no value', () => {
    expect(addDecimal('1.50', '2.5')).toBe('4');
    expect(addDecimal('0', '0')).toBe('0');
  });
});

describe('floorToStep', () => {
  it('rounds down to a multiple of the step, never up', () => {
    expect(floorToStep('10.99999999', '0.1')).toBe('10.9');
    expect(floorToStep('1.74', '0.5')).toBe('1.5');
    expect(floorToStep('37', '10')).toBe('30');
    expect(floorToStep('1.9', '1')).toBe('1');
    expect(floorToStep('0.123456789', '0.00001000')).toBe('0.12345');
  });

  it('leaves a value that is already a multiple of the step as it is', () => {
    expect(floorToStep('5', '0.001')).toBe('5');
    expect(floorToStep('2.20', '0.10000000')).toBe('2.2');
  });

  it('gives zero when the value is below one step, which the caller reads as "nothing to sell"', () => {
    expect(floorToStep('0.0009', '0.001')).toBe('0');
    expect(floorToStep('0', '0.1')).toBe('0');
  });

  it('writes no exponent, however small or large', () => {
    expect(floorToStep('0.00000001', '0.00000001')).toBe('0.00000001');
    expect(floorToStep('1000000000000000000000', '1')).toBe('1000000000000000000000');
  });

  it('refuses a step that is zero, and values that are not decimals', () => {
    expect(() => floorToStep('1', '0')).toThrow(DecimalError);
    expect(() => floorToStep('1', '0.00000000')).toThrow(DecimalError);
    expect(() => floorToStep('-1', '0.1')).toThrow(DecimalError);
    expect(() => floorToStep('1', '1e-1')).toThrow(DecimalError);
  });
});

describe('floorToDecimals', () => {
  it('cuts the digits beyond the precision, without rounding', () => {
    expect(floorToDecimals('1.23456789', 4)).toBe('1.2345');
    expect(floorToDecimals('1.99999999', 0)).toBe('1');
    expect(floorToDecimals('0.99999999', 2)).toBe('0.99');
    expect(floorToDecimals('0.00000001', 8)).toBe('0.00000001');
    expect(floorToDecimals('0.000000019', 8)).toBe('0.00000001');
  });

  it('leaves a value with fewer digits as it is', () => {
    expect(floorToDecimals('12.5', 8)).toBe('12.5');
    expect(floorToDecimals('12.50', 8)).toBe('12.5');
  });

  it('refuses a precision that is not a whole number from 0 to 18, and a non-decimal', () => {
    expect(() => floorToDecimals('1', -1)).toThrow(DecimalError);
    expect(() => floorToDecimals('1', 1.5)).toThrow(DecimalError);
    expect(() => floorToDecimals('1', 19)).toThrow(DecimalError);
    expect(() => floorToDecimals('x', 2)).toThrow(DecimalError);
  });
});

describe('divideDecimal', () => {
  it('divides and cuts at the decimals asked for', () => {
    expect(divideDecimal('100', '3', 8)).toBe('33.33333333');
    expect(divideDecimal('1', '8', 2)).toBe('0.12');
    expect(divideDecimal('9.9', '3', 8)).toBe('3.3');
    expect(divideDecimal('0', '5', 8)).toBe('0');
  });

  it('is the average price of a fill: the quote paid over the quantity bought', () => {
    expect(divideDecimal('10.00000000', '22.2', 8)).toBe('0.45045045');
  });

  it('refuses a division by zero and a value that is not a decimal', () => {
    expect(() => divideDecimal('1', '0', 8)).toThrow(DecimalError);
    expect(() => divideDecimal('1', '0.000', 8)).toThrow(DecimalError);
    expect(() => divideDecimal('x', '1', 8)).toThrow(DecimalError);
  });
});

describe('subtractDecimal', () => {
  it('gives the exact difference, with a minus sign when the second is larger', () => {
    expect(subtractDecimal('10', '4')).toBe('6');
    expect(subtractDecimal('0.3', '0.1')).toBe('0.2');
    expect(subtractDecimal('4', '10')).toBe('-6');
    expect(subtractDecimal('0.1', '0.30000001')).toBe('-0.20000001');
  });

  it('never writes a negative zero', () => {
    expect(subtractDecimal('1.5', '1.50')).toBe('0');
    expect(subtractDecimal('0', '0')).toBe('0');
  });

  it('reads a signed value too, so a loss can be taken from a gain', () => {
    expect(subtractDecimal('-2', '3')).toBe('-5');
    expect(subtractDecimal('2', '-3')).toBe('5');
  });

  it('refuses a value that is not a decimal', () => {
    expect(() => subtractDecimal('x', '1')).toThrow(DecimalError);
    expect(() => subtractDecimal('1', '1e3')).toThrow(DecimalError);
    expect(() => subtractDecimal('--1', '1')).toThrow(DecimalError);
    expect(() => subtractDecimal('-', '1')).toThrow(DecimalError);
  });
});

describe('addSignedDecimal', () => {
  it('adds a gain and a loss exactly, in either order', () => {
    expect(addSignedDecimal('5.5', '-2.25')).toBe('3.25');
    expect(addSignedDecimal('-2.25', '5.5')).toBe('3.25');
    expect(addSignedDecimal('-5', '2')).toBe('-3');
    expect(addSignedDecimal('-1.5', '-2.5')).toBe('-4');
    expect(addSignedDecimal('0.1', '0.2')).toBe('0.3');
  });

  it('gives "0", not a negative zero, when they cancel', () => {
    expect(addSignedDecimal('-1.5', '1.5')).toBe('0');
    expect(addSignedDecimal('0', '-0')).toBe('0');
  });
});

describe('proportionOf', () => {
  it('is the value times the part over the whole, with one multiplication and one cut', () => {
    expect(proportionOf('100', '1', '4', 18)).toBe('25');
    expect(proportionOf('10', '1', '3', 8)).toBe('3.33333333');
    expect(proportionOf('0.5', '3', '9', 2)).toBe('0.16');
  });

  it('is exact when the part is the whole, whatever the scales', () => {
    expect(proportionOf('123.456789', '7.7', '7.70', 18)).toBe('123.456789');
    expect(proportionOf('0.00000001', '3', '3', 18)).toBe('0.00000001');
  });

  it('cuts DOWN, never rounds up', () => {
    expect(proportionOf('2', '2', '3', 4)).toBe('1.3333');
    expect(proportionOf('1', '2', '3', 4)).toBe('0.6666');
  });

  it('gives "0" for a value of zero and refuses a whole of zero', () => {
    expect(proportionOf('0', '5', '7', 8)).toBe('0');
    expect(() => proportionOf('1', '1', '0', 8)).toThrow(DecimalError);
    expect(() => proportionOf('1', '1', '0.00', 8)).toThrow(DecimalError);
  });

  it('refuses a value that is not a decimal and a precision that cannot be used', () => {
    expect(() => proportionOf('x', '1', '2', 8)).toThrow(DecimalError);
    expect(() => proportionOf('1', '-1', '2', 8)).toThrow(DecimalError);
    expect(() => proportionOf('1', '1', '2', 19)).toThrow(DecimalError);
  });
});
