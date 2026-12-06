/**
 * A price per unit as it was written - the one that came with an alert, or an order's average price - for display: the integer part grouped in
 * thousands and every decimal kept. It is NOT rounded and never goes through `Number`: a price per unit is not an amount held (a coin at
 * 0.00001234 must not read "0.00"), and trailing zeros are part of what was written. A text that is not a plain decimal string is given back
 * as it is.
 */
const PLAIN_DECIMAL = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;

export const formatWrittenPrice = (price: string): string => {
  const match = PLAIN_DECIMAL.exec(price);
  if (match === null) return price;
  const [, whole = '', fraction = ''] = match;
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction}`;
};
