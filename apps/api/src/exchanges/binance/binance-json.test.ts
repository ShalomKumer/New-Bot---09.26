import { describe, expect, it } from 'vitest';
import { keepBigWholeNumbers, parseExchangeJson } from './binance-json.js';

// Every reply here is written as TEXT: a big number written as a literal in this file would already have lost its digits.
describe('parseExchangeJson', () => {
  it('reads a reply whose numbers are all exact precisely as JSON.parse does', () => {
    const text =
      '{"uid":354937868,"below":-5,"price":1.25,"top":9007199254740991,"bottom":-9007199254740991,' +
      '"written":"1234567890123456789","list":[true,null,{"nothing":0}],"power":1e3,"zero":-0}';

    expect(parseExchangeJson(text)).toEqual(JSON.parse(text));
  });

  it.each([
    '9007199254740992',
    '9007199254740993',
    '1234567890123456789',
    '9223372036854775807',
    '-9223372036854775808',
    '9999999999999999999',
  ])('keeps every digit of %s, a whole number too big for a JavaScript number', (written) => {
    expect(parseExchangeJson(`{"id":${written}}`)).toEqual({ id: BigInt(written) });
  });

  it('keeps them wherever they are: in a list, deep inside, or on their own', () => {
    expect(parseExchangeJson('{"a":[{"b":{"id":9007199254740993}}]}')).toEqual({
      a: [{ b: { id: 9007199254740993n } }],
    });
    expect(parseExchangeJson('[9007199254740993]')).toEqual([9007199254740993n]);
    expect(parseExchangeJson('9007199254740993')).toBe(9007199254740993n);
  });

  // Nothing longer than a 64-bit id is turned into a bigint: that costs more the longer the text is.
  it.each(['1e20', '1.2e19', '12345678901234567890.5', '10000000000000000000', '9'.repeat(5000)])(
    'leaves %s the number it always was: not a whole number, or longer than any 64-bit id',
    (written) => {
      expect(parseExchangeJson(`{"x":${written}}`)).toEqual({ x: Number(written) });
    },
  );

  it.each(['', '<html>', '{oops'])('throws a SyntaxError for %j, which is not JSON', (text) => {
    expect(() => parseExchangeJson(text)).toThrow(SyntaxError);
  });

  it('leaves a number as it is when the runtime says nothing of how it was written, so the schemas refuse it', () => {
    expect(keepBigWholeNumbers('id', 2 ** 60)).toBe(2 ** 60);
    expect(keepBigWholeNumbers('id', 2 ** 60, {})).toBe(2 ** 60);
  });
});
