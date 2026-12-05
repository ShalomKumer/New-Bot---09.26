import type {
  BotAssetAmount,
  BotOpenPosition,
  BotQuoteResult,
  ExchangeNetwork,
  OrderSide,
} from '@app/shared';
import {
  addDecimal,
  addSignedDecimal,
  compareDecimal,
  isDecimalString,
  isZero,
  proportionOf,
  subtractDecimal,
} from '../../platform/money/decimal.js';

/**
 * The ledger of one bot: what its CONFIRMED orders, replayed in the order of the signals, made of its money (docs/engine.md, ADR-12).
 * Pure: it holds no database and no clock, so every rule here is a test of strings.
 *
 * The rules:
 * - Only what the exchange confirmed counts, at the exchange's own quantities and amounts, after its commissions - never the alert's price.
 * - A position is the coin THE BOT bought and has not sold, kept per (network, sub-account, symbol) as two running totals - the quantity and
 *   what it cost - and never as an average price: a sell takes its part of the cost with ONE multiplication and ONE division at the widest
 *   scale, so nothing is cut in between.
 * - A buy adds what the exchange delivered (the filled quantity less a commission taken in that coin) and what it cost (what was paid plus
 *   a commission taken in the quote coin). A sell is counted for the quantity the bot recorded buying and no more; coin beyond that was
 *   deposited by the person or left from before the bot, and is shown apart as "beyond what the bot recorded buying" - never a result.
 * - A sell that is filled in full is the strategy's own 100%: it ends the bot's position, and what it did not sell (dust below the exchange's
 *   step, or coin the person withdrew) leaves without a result. What was left is remembered as a quantity only, so the next sell is not
 *   called "beyond" for selling that dust. A sell the exchange closed part way takes its part and leaves the rest as the bot's.
 * - A commission in a coin that is neither of the symbol's two (BNB) is not converted: it is added up apart and the answer says how much was left out.
 * - Amounts never meet across networks or across quote coins: each result is its own.
 */

/** The digits a share of a sell is cut at: far beyond any exchange's precision, so the one cut leaves no value worth counting. */
const WIDEST = 18;

/** One order that the exchange confirmed, as the ledger reads it. */
export interface LedgerOrder {
  readonly side: OrderSide;
  /** `filled` is a sell in full; `partially_filled` is an order the exchange closed with part of it done. */
  readonly status: 'filled' | 'partially_filled';
  readonly network: ExchangeNetwork;
  readonly accountExchangeUid: string;
  readonly symbol: string;
  readonly baseAsset: string;
  readonly quoteAsset: string;
  readonly executedQuantity: string;
  readonly executedQuoteQuantity: string;
  readonly commissions: readonly { readonly asset: string; readonly amount: string }[];
}

/** Where the numbers are asked for: the bot's present network and sub-account. */
export interface LedgerScope {
  readonly network: ExchangeNetwork;
  readonly accountExchangeUid: string;
}

/** What the ledger knows once every order is in. */
export interface LedgerSummary {
  readonly results: readonly BotQuoteResult[];
  readonly openPositions: readonly BotOpenPosition[];
  readonly beyondRecorded: readonly BotAssetAmount[];
  readonly commissionsLeftOut: readonly BotAssetAmount[];
  readonly ordersLeftOut: number;
}

export interface Ledger {
  /** Takes one confirmed order. Orders must come in the order of their signals (`signalReceivedAt`, then `signalId`). */
  add(order: LedgerOrder): void;
  /** The numbers of one network, and the open position of one sub-account of it. */
  summary(scope: LedgerScope): LedgerSummary;
}

interface Position {
  readonly network: ExchangeNetwork;
  readonly accountExchangeUid: string;
  readonly symbol: string;
  readonly baseAsset: string;
  readonly quoteAsset: string;
  quantity: string;
  cost: string;
  /** What a sell in full left unsold: the bot's own coin whose cost no longer counts (dust, or coin withdrawn). */
  leftBehind: string;
}

interface Closed {
  readonly network: ExchangeNetwork;
  readonly quoteAsset: string;
  result: string;
  sells: number;
}

const ZERO = '0';

/** `a - b`, and zero when `b` is larger: for an amount that cannot go below nothing. */
const subtractFloorZero = (a: string, b: string): string => {
  const difference = subtractDecimal(a, b);
  return difference.startsWith('-') ? ZERO : difference;
};

/** The smaller of two unsigned decimals. */
const smaller = (a: string, b: string): string => (compareDecimal(a, b) <= 0 ? a : b);

/** A sum of one coin on one network. */
interface Tally {
  readonly network: ExchangeNetwork;
  readonly asset: string;
  amount: string;
}

/** Adds `amount` of `asset` to the tally of its network: a sum never meets another network's. */
const tally = (
  map: Map<string, Tally>,
  network: ExchangeNetwork,
  asset: string,
  amount: string,
): void => {
  const key = `${network}|${asset}`;
  const existing = map.get(key);
  if (existing === undefined) map.set(key, { network, asset, amount });
  else existing.amount = addDecimal(existing.amount, amount);
};

/** The tallies of one network as amounts, in the order of the coins' names, leaving out what is zero. */
const amountsOf = (map: ReadonlyMap<string, Tally>, network: ExchangeNetwork): BotAssetAmount[] =>
  [...map.values()]
    .filter((entry) => entry.network === network && !isZero(entry.amount))
    .sort((a, b) => (a.asset < b.asset ? -1 : a.asset > b.asset ? 1 : 0))
    .map(({ asset, amount }) => ({ asset, amount }));

/** Whether every amount of an order is a decimal the ledger can read, and something was traded. */
const isReadable = (order: LedgerOrder): boolean =>
  isDecimalString(order.executedQuantity) &&
  isDecimalString(order.executedQuoteQuantity) &&
  !isZero(order.executedQuantity) &&
  order.commissions.every((commission) => isDecimalString(commission.amount));

/** Builds an empty ledger. */
export const createLedger = (): Ledger => {
  const positions = new Map<string, Position>();
  const closed = new Map<string, Closed>();
  const beyond = new Map<string, Tally>();
  const leftOut = new Map<string, Tally>();
  const unusable = new Map<ExchangeNetwork, number>();

  const positionOf = (order: LedgerOrder): Position => {
    const key = `${order.network}|${order.accountExchangeUid}|${order.symbol}`;
    const existing = positions.get(key);
    if (existing !== undefined) return existing;
    const created: Position = {
      network: order.network,
      accountExchangeUid: order.accountExchangeUid,
      symbol: order.symbol,
      baseAsset: order.baseAsset,
      quoteAsset: order.quoteAsset,
      quantity: ZERO,
      cost: ZERO,
      leftBehind: ZERO,
    };
    positions.set(key, created);
    return created;
  };

  const closedOf = (order: LedgerOrder): Closed => {
    const key = `${order.network}|${order.quoteAsset}`;
    const existing = closed.get(key);
    if (existing !== undefined) return existing;
    const created: Closed = {
      network: order.network,
      quoteAsset: order.quoteAsset,
      result: ZERO,
      sells: 0,
    };
    closed.set(key, created);
    return created;
  };

  /** The commissions of an order by what they were taken in: the base coin, the quote coin, and the rest (left out, not converted). */
  const splitCommissions = (order: LedgerOrder): { base: string; quote: string } => {
    let base = ZERO;
    let quote = ZERO;
    for (const { asset, amount } of order.commissions) {
      if (asset === order.baseAsset) base = addDecimal(base, amount);
      else if (asset === order.quoteAsset) quote = addDecimal(quote, amount);
      else tally(leftOut, order.network, asset, amount);
    }
    return { base, quote };
  };

  const buy = (order: LedgerOrder, commission: { base: string; quote: string }): void => {
    const position = positionOf(order);
    const delivered = subtractFloorZero(order.executedQuantity, commission.base);
    position.quantity = addDecimal(position.quantity, delivered);
    position.cost = addDecimal(
      position.cost,
      addDecimal(order.executedQuoteQuantity, commission.quote),
    );
  };

  const sell = (order: LedgerOrder, commission: { base: string; quote: string }): void => {
    const position = positionOf(order);
    // What left the account: the quantity sold, and a commission taken in the same coin (it is gone too).
    const sold = addDecimal(order.executedQuantity, commission.base);
    const proceeds = subtractFloorZero(order.executedQuoteQuantity, commission.quote);

    const botsPart = smaller(sold, position.quantity);
    const notTheBots = subtractDecimal(sold, botsPart);
    // Dust left by an earlier sell in full is the bot's own coin: selling it is not "beyond what the bot recorded buying".
    const fromLeftBehind = smaller(notTheBots, position.leftBehind);
    position.leftBehind = subtractDecimal(position.leftBehind, fromLeftBehind);
    tally(beyond, order.network, order.baseAsset, subtractDecimal(notTheBots, fromLeftBehind));

    if (!isZero(botsPart)) {
      // The bot's part of what the sell brought, and of what its coin cost: each ONE multiplication and ONE division. A whole is not divided.
      const proceedsShare =
        compareDecimal(botsPart, sold) === 0
          ? proceeds
          : proportionOf(proceeds, botsPart, sold, WIDEST);
      const costShare =
        compareDecimal(botsPart, position.quantity) === 0
          ? position.cost
          : proportionOf(position.cost, botsPart, position.quantity, WIDEST);
      const result = closedOf(order);
      result.result = addSignedDecimal(result.result, subtractDecimal(proceedsShare, costShare));
      result.sells += 1;
      position.quantity = subtractDecimal(position.quantity, botsPart);
      position.cost = subtractFloorZero(position.cost, costShare);
    }

    // A sell in full is the strategy's own 100%: the position ends, and what was left unsold is remembered as a quantity only.
    if (order.status === 'filled') {
      position.leftBehind = addDecimal(position.leftBehind, position.quantity);
      position.quantity = ZERO;
      position.cost = ZERO;
    }
  };

  return {
    add: (order) => {
      if (!isReadable(order)) {
        unusable.set(order.network, (unusable.get(order.network) ?? 0) + 1);
        return;
      }
      const commission = splitCommissions(order);
      if (order.side === 'buy') buy(order, commission);
      else sell(order, commission);
    },

    summary: (scope) => {
      const results: BotQuoteResult[] = [...closed.values()]
        .filter((entry) => entry.network === scope.network)
        .sort((a, b) => (a.quoteAsset < b.quoteAsset ? -1 : a.quoteAsset > b.quoteAsset ? 1 : 0))
        .map((entry) => ({
          quoteAsset: entry.quoteAsset,
          closedResult: entry.sells === 0 ? null : entry.result,
          closedSells: entry.sells,
        }));
      const openPositions: BotOpenPosition[] = [...positions.values()]
        .filter(
          (position) =>
            position.network === scope.network &&
            position.accountExchangeUid === scope.accountExchangeUid &&
            !isZero(position.quantity),
        )
        .sort((a, b) => (a.symbol < b.symbol ? -1 : a.symbol > b.symbol ? 1 : 0))
        .map((position) => ({
          symbol: position.symbol,
          baseAsset: position.baseAsset,
          quoteAsset: position.quoteAsset,
          quantity: position.quantity,
          cost: position.cost,
        }));
      return {
        results,
        openPositions,
        beyondRecorded: amountsOf(beyond, scope.network),
        commissionsLeftOut: amountsOf(leftOut, scope.network),
        ordersLeftOut: unusable.get(scope.network) ?? 0,
      };
    },
  };
};
