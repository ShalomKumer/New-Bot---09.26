/** The coin the exchange prices a strategy's pair in, for the one family this rule knows. */
const USDT = 'USDT';

/** What may follow the strategy's coin in an alert: "USD" and at most one letter or digit (USD, USDT, USDC, USDD, USDY, USD1, ...). */
const DOLLAR_ENDING = /^USD[A-Z0-9]?$/;

/**
 * Whether an alert's ticker names the strategy's pair (docs/engine.md, "The alert contract"). The strategy's own symbol always does. For a
 * strategy priced in USDT, so does its coin followed by any kind of dollar - the chart an alert is set on may be BTCUSD, BTCUSDC or
 * SOLUSDD, and the owner's decision of 2026-12-10 is that the bot still buys and sells the strategy's coin against USDT. Nothing wider:
 * another coin, a coin whose name only starts with the strategy's (ETHFI is not ETH), a price in anything that is not a dollar, or a
 * longer ending is refused as before.
 *
 * This is a CHECK of the alert and nothing more: the signal keeps the strategy's own symbol, and what is traded - and which balance is
 * read - comes from the exchange's rules for that symbol (`getSymbolRules`), never from these letters.
 */
export const alertNamesStrategyPair = (ticker: string, strategySymbol: string): boolean => {
  if (ticker === strategySymbol) return true;
  if (!strategySymbol.endsWith(USDT)) return false;
  const coin = strategySymbol.slice(0, -USDT.length);
  if (coin.length === 0 || !ticker.startsWith(coin)) return false;
  return DOLLAR_ENDING.test(ticker.slice(coin.length));
};
