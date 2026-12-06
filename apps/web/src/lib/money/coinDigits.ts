/** The coins that are worth one dollar: an amount of one is shown to the cent. */
const CENT_COINS: ReadonlySet<string> = new Set(['USDT', 'USDC', 'FDUSD', 'BUSD', 'TUSD', 'DAI']);

/** The most digits any coin's amount is shown with: the exchange's own precision for the smallest coins. */
export const QUANTITY_DIGITS = 8;

/**
 * How many digits after the point the amount of a coin is shown with. A coin worth a dollar is shown to the cent; any other coin keeps all its
 * eight digits, because a cent of it can be a great deal of money or none at all and the page does not know the rate (no source of rates exists,
 * docs/engine.md, ADR-12). It is for display only: what the API holds is never rounded.
 */
export const digitsForCoin = (asset: string): number =>
  CENT_COINS.has(asset) ? 2 : QUANTITY_DIGITS;
