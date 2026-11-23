import type { FailureKind, OrderSide, OrderSkipReason } from '@app/shared';
import type { SymbolRules } from '../../../exchanges/exchange-order.types.js';
import {
  compareDecimal,
  floorToDecimals,
  floorToStep,
  isZero,
} from '../../../platform/money/decimal.js';

/** What to do with an order once the exchange's rules and the account's balance are known. */
export type SizeDecision =
  | { readonly kind: 'send'; readonly side: 'buy'; readonly quoteAmount: string }
  | { readonly kind: 'send'; readonly side: 'sell'; readonly quantity: string }
  /** Nothing to do, and that is not an error (a sell with nothing to sell). */
  | { readonly kind: 'skip'; readonly reason: OrderSkipReason }
  /** Something stands in the way and nothing is sent: recorded, and the bot stays on. */
  | { readonly kind: 'fail'; readonly failure: FailureKind };

/** The asset whose free balance sizes the order: a buy spends the quote asset (USDT), a sell sells the base (the coin). */
export const balanceAssetFor = (side: OrderSide, rules: SymbolRules): string =>
  side === 'buy' ? rules.quoteAsset : rules.baseAsset;

/**
 * How much to trade: the bot is long-only and uses all it has (docs/engine.md, "Not in this stage"). A buy spends the whole free quote
 * balance, a sell sells the whole free coin balance, each cut DOWN to what the exchange takes - never rounded up, so an order never asks
 * for more than the account holds. Every amount is a decimal string; nothing here is a number.
 *
 * Pure: the balance and the rules come in, a decision comes out. An order the exchange would refuse for a filter this does not know (the
 * minimum value of a sell, which needs a price) is sent and comes back refused, and is recorded as such.
 */
export const sizeOrder = ({
  side,
  rules,
  freeBalance,
}: {
  side: OrderSide;
  rules: SymbolRules;
  freeBalance: string;
}): SizeDecision => {
  if (!rules.tradable) return { kind: 'fail', failure: 'symbol_unsupported' };

  if (side === 'buy') {
    if (!rules.marketBuyByQuoteAllowed) return { kind: 'fail', failure: 'symbol_unsupported' };
    const quoteAmount = floorToDecimals(freeBalance, rules.quoteDecimals);
    if (isZero(quoteAmount) || compareDecimal(quoteAmount, rules.minQuoteAmount) < 0) {
      return { kind: 'fail', failure: 'insufficient_balance' };
    }
    return { kind: 'send', side: 'buy', quoteAmount };
  }

  let quantity = floorToStep(freeBalance, rules.marketSellStep);
  // The exchange takes only so much in one order; the rest waits for the next sell signal.
  if (
    rules.marketSellMaxQuantity !== null &&
    compareDecimal(quantity, rules.marketSellMaxQuantity) > 0
  ) {
    quantity = rules.marketSellMaxQuantity;
  }
  if (isZero(quantity) || compareDecimal(quantity, rules.marketSellMinQuantity) < 0) {
    return { kind: 'skip', reason: 'nothing_to_sell' };
  }
  return { kind: 'send', side: 'sell', quantity };
};
