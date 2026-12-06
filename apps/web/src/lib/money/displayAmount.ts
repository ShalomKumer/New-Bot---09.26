/**
 * An amount of money as a decimal STRING, written for the page. The API sends every amount as a string (docs/engine.md, ADR-4: a float cannot
 * hold an exchange amount), so nothing here goes through `Number`: the text is read as whole units of a power of ten, rounded with BigInt, and
 * written back. The rounding is for display only; the number the API holds is never changed (rule 25 of docs/design/data-pages.md).
 */

/** Which way an amount points: a result can be a gain or a loss, a quantity is only ever positive. */
export type AmountSign = 'positive' | 'negative' | 'zero';

/** One amount, ready to be put in a card. */
export interface DisplayAmount {
  /** The size of the amount without its sign, rounded and grouped by thousands ("1,234.50"). */
  readonly text: string;
  /** The sign of the TRUE value, so a loss that rounds to nothing is still a loss. */
  readonly sign: AmountSign;
  /**
   * True when the value is not zero but is smaller than the last digit shown. `text` is then that last digit ("0.01"), and the page says "less
   * than" - never "0", which would say that nothing happened.
   */
  readonly belowLastDigit: boolean;
}

export interface FormatAmountOptions {
  /** Drop the zeros at the end of the fraction ("0.01500000" is "0.015"): for a quantity of a coin, never for money. */
  readonly trim?: boolean;
}

/** The most characters read: far beyond any amount, and a bound on the work a broken answer can ask for. */
const MAX_LENGTH = 80;

/** The most digits after the point that are shown: wider than any exchange's precision. */
const MAX_DIGITS = 18;

/** An optional minus, then plain digits with an optional fraction: the shape the API writes (no plus, no exponent, no leading zero). */
const SIGNED_DECIMAL = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?$/;

/** The digits of a whole number with a comma between each three. */
const groupThousands = (whole: string): string => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** True for the text of a decimal the API could have written, signed or not. */
export const isAmountText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_LENGTH && SIGNED_DECIMAL.test(value);

/**
 * Rounds `value` to `digits` places after the point (half away from zero) and writes it. `null` for text that is not an amount: the page
 * says it cannot show the number, and never guesses one.
 */
export const formatAmount = (
  value: string,
  digits: number,
  { trim = false }: FormatAmountOptions = {},
): DisplayAmount | null => {
  if (!Number.isInteger(digits) || digits < 0 || digits > MAX_DIGITS) return null;
  if (value.length > MAX_LENGTH) return null;
  const match = SIGNED_DECIMAL.exec(value);
  if (match === null) return null;
  const negative = match[1] === '-';
  const whole = match[2] ?? '';
  const fraction = match[3] ?? '';

  const exact = BigInt(whole + fraction);
  const scale = fraction.length;
  let units = exact;
  if (scale > digits) {
    const divisor = 10n ** BigInt(scale - digits);
    units = (exact + divisor / 2n) / divisor;
  } else if (scale < digits) {
    units = exact * 10n ** BigInt(digits - scale);
  }

  const sign: AmountSign = exact === 0n ? 'zero' : negative ? 'negative' : 'positive';
  const belowLastDigit = exact !== 0n && units === 0n;
  // The smallest amount that the digits can show: "0.01" for two digits, "1" for none.
  if (belowLastDigit) units = 1n;

  const padded = units.toString().padStart(digits + 1, '0');
  const shownWhole = padded.slice(0, padded.length - digits);
  const shownFraction = digits === 0 ? '' : padded.slice(padded.length - digits);
  const fractionText = trim ? shownFraction.replace(/0+$/, '') : shownFraction;
  return {
    text: groupThousands(shownWhole) + (fractionText === '' ? '' : `.${fractionText}`),
    sign,
    belowLastDigit,
  };
};
