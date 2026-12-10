const DECIMAL = /^-?\d+(\.\d+)?$/;

/**
 * Adds amounts written as decimal strings, exactly: no float is ever made, so nothing is lost at the end of a long fraction. Used where the
 * site shows the sum of several bots' figures that the API only sends one by one (the cost of the open positions, summed per coin). Only the
 * same coin is ever added, by the caller. A value that is not a decimal makes the whole sum unknown (`null`), never a guess; an empty list is 0.
 */
export const addDecimals = (values: readonly string[]): string | null => {
  let digits = 0;
  for (const value of values) {
    if (!DECIMAL.test(value)) return null;
    digits = Math.max(digits, value.split('.')[1]?.length ?? 0);
  }

  let sum = 0n;
  for (const value of values) {
    const negative = value.startsWith('-');
    const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
    const scaled = BigInt(whole + fraction.padEnd(digits, '0'));
    sum += negative ? -scaled : scaled;
  }

  const negative = sum < 0n;
  const text = (negative ? -sum : sum).toString().padStart(digits + 1, '0');
  const whole = text.slice(0, text.length - digits);
  const fraction = text.slice(text.length - digits);
  return `${negative ? '-' : ''}${whole}${digits > 0 ? `.${fraction}` : ''}`;
};
