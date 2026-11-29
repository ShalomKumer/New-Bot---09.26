/**
 * Reading a reply of Binance as JSON without losing a digit. Binance's ids are 64-bit whole numbers (the testnet's account id has 19
 * digits), and `JSON.parse` reads every number as a JavaScript number, which holds a whole number exactly only up to 2^53 - past that
 * two different ids can read as one.
 */

/**
 * A whole number as JSON writes one (no point, no exponent) and no longer than a 64-bit id, which has 19 digits at most: turning a
 * text into a `bigint` costs more the longer it is.
 */
const WHOLE_NUMBER = /^-?\d{1,19}$/;

/** What the runtime tells a reviver besides the key and the value: the text a value was written with (TypeScript's lib does not name it). */
interface ReviverContext {
  readonly source?: string;
}

/**
 * The reviver: a whole number too big to be exact comes back as a `bigint` with the digits it was written with. Everything else is left
 * as `JSON.parse` read it - and so is a big number whose text the runtime does not give, which the schemas then refuse.
 */
export const keepBigWholeNumbers = (
  _key: string,
  value: unknown,
  context?: ReviverContext,
): unknown => {
  if (typeof value !== 'number' || Number.isSafeInteger(value)) return value;
  const written = context?.source;
  return written !== undefined && WHOLE_NUMBER.test(written) ? BigInt(written) : value;
};

/**
 * A reply's text as JSON. Throws as `JSON.parse` does: a `SyntaxError` for text that is not JSON, and - with a reviver, which walks the
 * reply level by level - a `RangeError` for one nested some thousands deep.
 */
export const parseExchangeJson = (text: string): unknown =>
  JSON.parse(text, keepBigWholeNumbers) as unknown;
