/**
 * The price that came with an alert, for display: the integer part grouped in thousands and every decimal kept, as the alert wrote them.
 * It is NOT rounded and never goes through `Number`: a price per unit is not an amount held (a coin at 0.00001234 must not read "0.00"), and
 * trailing zeros are part of what the alert said. A text that is not a plain decimal string is given back as it is.
 */
const PLAIN_DECIMAL = /^(0|[1-9][0-9]*)(\.[0-9]+)?$/;

export const formatSignalPrice = (price: string): string => {
  const match = PLAIN_DECIMAL.exec(price);
  if (match === null) return price;
  const [, whole = '', fraction = ''] = match;
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction}`;
};
