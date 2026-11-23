import { Types } from 'mongoose';
import {
  ExchangeAdapterError,
  type ExchangeAdapter,
  type ExchangeCredentials,
} from '../exchanges/adapter.js';
import { ExchangeOrderError, type PlacedOrder } from '../exchanges/exchange-order.types.js';
import { clientOrderIdFor } from '../modules/orders/client-order-id.js';
import { compareDecimal, floorToDecimals, floorToStep, isZero } from '../platform/money/decimal.js';

/**
 * How the walk against the testnet ended. `not_ready` is the account or the testnet not being in a state to try (a key that is
 * not accepted, no dollars, a symbol that is not listed): the testnet resets its balances and data from time to time, and that is not a
 * failure of the adapter. `failed` is something that went wrong with what was tried.
 */
export type TrialOutcome = 'done' | 'not_ready' | 'failed';

export interface TrialResult {
  readonly outcome: TrialOutcome;
  readonly reason?: string;
}

export interface TrialDependencies {
  readonly adapter: ExchangeAdapter;
  readonly credentials: ExchangeCredentials;
  readonly symbol: string;
  /** How many dollars (of the quote asset) the buy spends; it is floored to the symbol's decimals. */
  readonly quoteAmount: string;
  /** Where the walk writes: only our own words and numbers, never a key, a secret or the exchange's text. */
  readonly log: (line: string) => void;
  /** A fresh id for the signal and for the connection of each order; tests choose them. */
  readonly makeId?: () => string;
}

/** What a failure of the adapter says, in our words only. */
const describeFailure = (error: unknown): string => {
  if (error instanceof ExchangeOrderError) {
    return `${error.kind}${error.outcomeUnknown ? ', and the order may exist' : ''}`;
  }
  if (error instanceof ExchangeAdapterError) return error.reason;
  return "an error that is not the adapter's";
};

const notReady = (reason: string): TrialResult => ({ outcome: 'not_ready', reason });
const failed = (reason: string): TrialResult => ({ outcome: 'failed', reason });

const describeOrder = (order: PlacedOrder): string => {
  const price = order.averagePrice === null ? 'no fill' : `average price ${order.averagePrice}`;
  const commission =
    order.commissions.length === 0
      ? 'no commission'
      : `commission ${order.commissions.map((c) => `${c.amount} ${c.asset}`).join(', ')}`;
  return `${order.side} ${order.state}: ${order.executedQuantity} for ${order.executedQuoteAmount}, ${price}, ${commission}`;
};

/**
 * One walk against the testnet through the adapter, in the order the engine will use it: the key, the symbol's rules, the balance, a
 * market buy, the same order asked for by our id, then a market sell of what is held and the same question. The user runs it with a
 * testnet key of their own (`pnpm testnet:try`); nothing here is a test of the platform's rules, only of the adapter against the real
 * exchange. If a placement's outcome is unknown it asks the exchange by our id and reports what it finds - the guard the worker will use.
 */
export const runTestnetTrial = async ({
  adapter,
  credentials,
  symbol,
  quoteAmount,
  log,
  makeId = () => new Types.ObjectId().toString(),
}: TrialDependencies): Promise<TrialResult> => {
  // 1. The key.
  let info;
  try {
    info = await adapter.verifyApiKey(credentials);
  } catch (error) {
    return notReady(
      `the key was not checked (${describeFailure(error)}); make a key at testnet.binance.vision if the testnet was reset`,
    );
  }
  if (!info.canTrade) return notReady('the key cannot trade on the spot market');
  log('The key is accepted and can trade.');

  // 2. The rules.
  let rules;
  try {
    rules = await adapter.getSymbolRules(symbol);
  } catch (error) {
    return notReady(`the rules of ${symbol} could not be read (${describeFailure(error)})`);
  }
  if (rules === null) return notReady(`the testnet does not list ${symbol}`);
  if (!rules.tradable) return notReady(`${symbol} is not trading now`);
  if (!rules.marketBuyByQuoteAllowed)
    return notReady(`${symbol} does not take a market buy by amount`);
  log(
    `${symbol}: ${rules.baseAsset} priced in ${rules.quoteAsset}; a market sell goes by steps of ${rules.marketSellStep} (at least ${rules.marketSellMinQuantity}); an order is worth at least ${rules.minQuoteAmount} ${rules.quoteAsset}.`,
  );

  // 3. The money.
  const spend = floorToDecimals(quoteAmount, rules.quoteDecimals);
  if (compareDecimal(spend, rules.minQuoteAmount) < 0) {
    return notReady(`${spend} ${rules.quoteAsset} is below the minimum of ${rules.minQuoteAmount}`);
  }
  let quoteBefore;
  try {
    quoteBefore = await adapter.getFreeBalance(credentials, rules.quoteAsset);
  } catch (error) {
    return notReady(`the balance could not be read (${describeFailure(error)})`);
  }
  log(`Free ${rules.quoteAsset} before: ${quoteBefore}.`);
  if (compareDecimal(quoteBefore, spend) < 0) {
    return notReady(
      `the account holds ${quoteBefore} ${rules.quoteAsset} and the buy needs ${spend}; the testnet resets balances from time to time - fund the account again`,
    );
  }

  // 4. The buy, and the order asked for by our id.
  const buyId = clientOrderIdFor(makeId(), makeId());
  const asked = async (id: string): Promise<PlacedOrder | null | 'could_not_ask'> => {
    try {
      return await adapter.getOrderByClientId(credentials, symbol, id);
    } catch {
      return 'could_not_ask';
    }
  };

  let bought: PlacedOrder;
  try {
    bought = await adapter.placeMarketBuy(credentials, {
      symbol,
      clientOrderId: buyId,
      quoteAmount: spend,
    });
  } catch (error) {
    if (error instanceof ExchangeOrderError && error.outcomeUnknown) {
      log('The outcome of the buy is unknown. Asking the exchange by our id, as the worker will:');
      const found = await asked(buyId);
      log(
        found === 'could_not_ask'
          ? '  could not ask.'
          : found === null
            ? '  the exchange has no such order yet - not proof that none will appear: the worker asks again after a pause.'
            : `  found: ${describeOrder(found)}`,
      );
    }
    return failed(`the buy failed (${describeFailure(error)})`);
  }
  log(`Bought: ${describeOrder(bought)}.`);
  const boughtAgain = await asked(buyId);
  if (
    boughtAgain === 'could_not_ask' ||
    boughtAgain === null ||
    boughtAgain.exchangeOrderId !== bought.exchangeOrderId ||
    boughtAgain.executedQuantity !== bought.executedQuantity
  ) {
    return failed('asked by our id, the exchange did not describe the same order');
  }
  log('Asked by our id, the exchange describes the same order.');

  // 5. The sell: all the base asset the account holds, floored to the step (the engine is long-only and sells everything).
  let held;
  try {
    held = await adapter.getFreeBalance(credentials, rules.baseAsset);
  } catch (error) {
    return failed(
      `the balance of ${rules.baseAsset} could not be read (${describeFailure(error)})`,
    );
  }
  const floored = floorToStep(held, rules.marketSellStep);
  // One order sells at most what the exchange allows (the worker will split a larger holding; the walk sells what one order may).
  const quantity =
    rules.marketSellMaxQuantity !== null && compareDecimal(floored, rules.marketSellMaxQuantity) > 0
      ? floorToStep(rules.marketSellMaxQuantity, rules.marketSellStep)
      : floored;
  log(`Free ${rules.baseAsset}: ${held}; to sell, floored to the step: ${quantity}.`);
  if (isZero(quantity) || compareDecimal(quantity, rules.marketSellMinQuantity) < 0) {
    return failed(
      `${quantity} ${rules.baseAsset} is below what a market sell may sell (${rules.marketSellMinQuantity})`,
    );
  }

  const sellId = clientOrderIdFor(makeId(), makeId());
  let sold: PlacedOrder;
  try {
    sold = await adapter.placeMarketSell(credentials, { symbol, clientOrderId: sellId, quantity });
  } catch (error) {
    if (error instanceof ExchangeOrderError && error.outcomeUnknown) {
      const found = await asked(sellId);
      log(
        found === 'could_not_ask'
          ? 'The outcome of the sell is unknown and the exchange could not be asked.'
          : found === null
            ? 'The outcome of the sell was unknown; the exchange has no such order yet (not proof).'
            : `The outcome of the sell was unknown; found: ${describeOrder(found)}`,
      );
    }
    return failed(`the sell failed (${describeFailure(error)})`);
  }
  log(`Sold: ${describeOrder(sold)}.`);
  const soldAgain = await asked(sellId);
  if (
    soldAgain === 'could_not_ask' ||
    soldAgain === null ||
    soldAgain.exchangeOrderId !== sold.exchangeOrderId
  ) {
    return failed('asked by our id, the exchange did not describe the sell');
  }
  log('Asked by our id, the exchange describes the same sell.');

  try {
    log(
      `Free ${rules.quoteAsset} after: ${await adapter.getFreeBalance(credentials, rules.quoteAsset)}.`,
    );
  } catch {
    log('The balance after could not be read.');
  }
  return { outcome: 'done' };
};
