import { describe, expect, it } from 'vitest';
import { errorCodeOf, orderFailureOf, readFailureOf } from './binance-errors.js';
import type { HttpAnswer } from './binance-http.js';

const answer = (status: number, body: unknown): HttpAnswer => ({
  status,
  ok: status >= 200 && status < 300,
  body,
});

describe('errorCodeOf', () => {
  it("reads Binance's code, and nothing from anything else", () => {
    expect(errorCodeOf(answer(400, { code: -2010, msg: 'x' }))).toBe(-2010);
    expect(errorCodeOf(answer(400, { code: '-2010' }))).toBeUndefined();
    expect(errorCodeOf(answer(400, { code: -1.5 }))).toBeUndefined();
    expect(errorCodeOf(answer(400, undefined))).toBeUndefined();
    expect(errorCodeOf(answer(400, 'text'))).toBeUndefined();
    expect(errorCodeOf(answer(400, null))).toBeUndefined();
  });
});

describe('readFailureOf', () => {
  it('is nothing for an answer that is fine', () => {
    expect(readFailureOf(answer(200, {}))).toBeUndefined();
  });

  it.each([
    [400, { code: -1021 }, 'clock'],
    [401, { code: -2015 }, 'invalid_credentials'],
    [400, { code: -1022 }, 'invalid_credentials'],
    [401, {}, 'invalid_credentials'],
    [429, { code: -1003 }, 'unreachable'],
    [418, {}, 'unreachable'],
    [403, {}, 'unreachable'],
    [451, {}, 'unreachable'],
    [503, undefined, 'unreachable'],
    [400, { code: -2011 }, 'unknown'],
    [404, {}, 'unknown'],
  ])('reads a %i with %j as %s', (status, body, reason) => {
    expect(readFailureOf(answer(status, body))).toBe(reason);
  });
});

describe('orderFailureOf', () => {
  it('says the order may exist for everything that is not a clear refusal', () => {
    for (const a of [
      answer(400, { code: -1000, msg: 'An unknown error occurred while processing the request.' }),
      answer(400, { code: -1008, msg: 'Server is currently overloaded.' }),
      answer(400, { code: -1016, msg: 'This service is no longer available.' }),
      answer(400, { code: -9999 }),
      answer(400, { code: -2011 }),
      answer(500, {}),
      answer(502, undefined),
      answer(400, { code: -1007 }),
      answer(200, { code: -1006 }),
      answer(400, undefined),
      answer(409, 'conflict'),
    ]) {
      expect(orderFailureOf(a).outcomeUnknown, JSON.stringify(a)).toBe(true);
    }
  });

  it("says the order does not exist only for a refusal in Binance's own code, or a status that is refused before processing", () => {
    for (const a of [
      answer(400, { code: -2010, msg: 'Account has insufficient balance for requested action.' }),
      answer(400, { code: -1121 }),
      answer(401, { code: -2015 }),
      answer(400, { code: -1013 }),
      answer(400, { code: -1021 }),
      answer(400, { code: -1111, msg: 'Parameter has too much precision.' }),
      answer(400, { code: -1102 }),
      answer(400, { code: -1003 }),
      answer(429, {}),
      answer(418, {}),
      answer(403, undefined),
      answer(451, undefined),
    ]) {
      expect(orderFailureOf(a).outcomeUnknown, JSON.stringify(a)).toBe(false);
    }
  });

  it('classifies the two rejections that share -2010 by their message, case aside, and keeps nothing of it', () => {
    expect(
      orderFailureOf(answer(400, { code: -2010, msg: 'ACCOUNT HAS INSUFFICIENT BALANCE' })).kind,
    ).toBe('insufficient_balance');
    expect(orderFailureOf(answer(400, { code: -2010, msg: 'Duplicate order sent.' })).kind).toBe(
      'duplicate_order',
    );
    expect(orderFailureOf(answer(400, { code: -2010 })).kind).toBe('unknown');
    // A duplicate id says an order with that id EXISTS: it is not "no order", so the caller reads it by id.
    expect(orderFailureOf(answer(400, { code: -2010, msg: 'Duplicate order sent.' }))).toEqual({
      kind: 'duplicate_order',
      outcomeUnknown: true,
    });
    expect(Object.keys(orderFailureOf(answer(400, { code: -2010, msg: 'secret text' })))).toEqual([
      'kind',
      'outcomeUnknown',
    ]);
  });

  it('puts a 5xx first: it says "unknown" even when it carries a code that would be a refusal', () => {
    expect(orderFailureOf(answer(503, { code: -2010, msg: 'insufficient balance' }))).toEqual({
      kind: 'transient',
      outcomeUnknown: true,
    });
  });
});
