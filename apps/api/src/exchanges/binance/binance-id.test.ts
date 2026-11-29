import { describe, expect, it } from 'vitest';
import { binanceId } from './binance-id.js';

const accountId = binanceId({ atLeast: 1n });
const orderId = binanceId({ atLeast: 0n });

describe('binanceId', () => {
  it.each([
    [354937868, '354937868'],
    [1, '1'],
    [Number.MAX_SAFE_INTEGER, '9007199254740991'],
    [9007199254740993n, '9007199254740993'],
    [1234567890123456789n, '1234567890123456789'],
    [9223372036854775807n, '9223372036854775807'],
  ])('reads %s as its digits', (value, digits) => {
    expect(accountId.safeParse(value)).toEqual({ success: true, data: digits });
  });

  it.each([
    ['zero, for an account', 0],
    ['a negative number', -5],
    ['a negative big number', -9007199254740993n],
    ['a fraction', 1.5],
    ['a number that may have lost digits', 2 ** 60],
    ['past 64 bits', 9223372036854775808n],
    ['digits in a string', '354937868'],
    ['not a number', Number.NaN],
    ['infinity', Number.POSITIVE_INFINITY],
    ['nothing', undefined],
    ['null', null],
    ['a boolean', true],
  ])('refuses %s', (_name, value) => {
    expect(accountId.safeParse(value).success).toBe(false);
  });

  it('takes zero where zero is an id, as an order may be numbered, and still nothing below it', () => {
    expect(orderId.safeParse(0)).toEqual({ success: true, data: '0' });
    expect(orderId.safeParse(-1).success).toBe(false);
  });
});
