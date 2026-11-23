/**
 * Money as decimal strings, with exact arithmetic on BigInt. A float cannot hold an exchange amount (0.1 + 0.2 is not 0.3), and a
 * library for the three operations the engine needs would be a dependency for nothing (docs/engine.md, ADR-4). Nothing here
 * touches `Number`.
 *
 * A decimal is an unsigned plain number: digits, an optional dot and digits. No sign, no exponent, no spaces, no leading zero
 * ("01"), no bare dot (".5", "5."). Whatever does not look like that is an error, never a guess.
 */

/** A value that is not a decimal, a step that is zero, or a precision that cannot be used. The message never holds the value. */
export class DecimalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecimalError';
  }
}

/** The shape of a decimal. */
export const DECIMAL_PATTERN = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;

/** The longest decimal read: far beyond any amount, and a bound on the work a hostile reply can ask for. */
const MAX_LENGTH = 80;

/** The most decimals `floorToDecimals` and `divideDecimal` produce: wider than any exchange's precision. */
const MAX_DECIMALS = 18;

/** A decimal as whole units of 10^-scale. */
interface Parsed {
  readonly units: bigint;
  readonly scale: number;
}

/** True for a plain unsigned decimal string of a sane length. */
export const isDecimalString = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_LENGTH && DECIMAL_PATTERN.test(value);

const parse = (value: string): Parsed => {
  if (!isDecimalString(value)) throw new DecimalError('Not a decimal number');
  const dot = value.indexOf('.');
  if (dot === -1) return { units: BigInt(value), scale: 0 };
  return {
    units: BigInt(value.slice(0, dot) + value.slice(dot + 1)),
    scale: value.length - dot - 1,
  };
};

/** The same number written with more decimals (never fewer). */
const rescale = (parsed: Parsed, scale: number): bigint =>
  parsed.units * 10n ** BigInt(scale - parsed.scale);

/** Units and a scale as text, with the zeros that carry no value dropped. */
const format = (units: bigint, scale: number): string => {
  if (scale === 0) return units.toString();
  const digits = units.toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale).replace(/0+$/, '');
  return fraction === '' ? whole : `${whole}.${fraction}`;
};

/** The value written without the zeros that carry no value: "0.50" is "0.5", "5.000" is "5". */
export const normalizeDecimal = (value: string): string => {
  const parsed = parse(value);
  return format(parsed.units, parsed.scale);
};

/** -1, 0 or 1: how the first compares with the second, whatever their lengths and scales. */
export const compareDecimal = (a: string, b: string): -1 | 0 | 1 => {
  const left = parse(a);
  const right = parse(b);
  const scale = Math.max(left.scale, right.scale);
  const x = rescale(left, scale);
  const y = rescale(right, scale);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** True for every spelling of zero ("0", "0.00000000"). */
export const isZero = (value: string): boolean => parse(value).units === 0n;

/** The exact sum. */
export const addDecimal = (a: string, b: string): string => {
  const left = parse(a);
  const right = parse(b);
  const scale = Math.max(left.scale, right.scale);
  return format(rescale(left, scale) + rescale(right, scale), scale);
};

/**
 * The value rounded DOWN to a multiple of `step` - the way an exchange wants a quantity ("0.1" of ADA, "0.00001" of BTC). Never
 * up: selling more than the account holds is refused. A value below one step gives "0", which the caller reads as "nothing to
 * send". A step of zero is an error (an exchange writes "0" for "no step of its own").
 */
export const floorToStep = (value: string, step: string): string => {
  const v = parse(value);
  const s = parse(step);
  if (s.units === 0n) throw new DecimalError('The step must be above zero');
  const scale = Math.max(v.scale, s.scale);
  const units = rescale(v, scale);
  const stepUnits = rescale(s, scale);
  return format((units / stepUnits) * stepUnits, scale);
};

const assertDecimals = (decimals: number): void => {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > MAX_DECIMALS) {
    throw new DecimalError('The precision must be a whole number from 0 to 18');
  }
};

/** The value with the digits beyond `decimals` cut off, not rounded: a quote amount may have no more digits than the symbol's precision. */
export const floorToDecimals = (value: string, decimals: number): string => {
  assertDecimals(decimals);
  const parsed = parse(value);
  if (parsed.scale <= decimals) return format(parsed.units, parsed.scale);
  const cut = 10n ** BigInt(parsed.scale - decimals);
  return format(parsed.units / cut, decimals);
};

/** `numerator / denominator` cut at `decimals` digits: the average price of a fill is the quote paid over the quantity bought. */
export const divideDecimal = (numerator: string, denominator: string, decimals: number): string => {
  assertDecimals(decimals);
  const top = parse(numerator);
  const bottom = parse(denominator);
  if (bottom.units === 0n) throw new DecimalError('Division by zero');
  // (top.units / 10^top.scale) / (bottom.units / 10^bottom.scale), scaled to `decimals` digits.
  const scaled =
    (top.units * 10n ** BigInt(decimals + bottom.scale)) /
    (bottom.units * 10n ** BigInt(top.scale));
  return format(scaled, decimals);
};
