import type { BotTradeRow, OrderStatus } from '@app/shared';

/** An amount of a coin, ready for the row: the value as the API sent it (a string) and the coin it names. */
export interface TradeAmount {
  readonly value: string;
  readonly asset: string;
}

/** What a traded order shows of its fill. A figure whose coin was not recorded is `null`: an amount always names its own coin, so it is never guessed. */
export interface TradeFigures {
  readonly quantity: TradeAmount | null;
  readonly total: TradeAmount | null;
  readonly averagePrice: TradeAmount | null;
}

/** The orders that traded: the only ones with figures (the API sends none for the others). */
const TRADED: ReadonlySet<OrderStatus> = new Set(['filled', 'partially_filled']);

/**
 * The figures of an order, or `null` for one that did not trade. For one that did, each figure is there only when the API sent it AND the
 * coin it is an amount of: a row never shows a number without its coin and never fills in a "0" for what was not recorded.
 */
export const tradeFiguresOf = (row: BotTradeRow): TradeFigures | null => {
  if (!TRADED.has(row.status)) return null;
  const amount = (value: string | null, asset: string | null): TradeAmount | null =>
    value !== null && asset !== null ? { value, asset } : null;
  return {
    quantity: amount(row.quantity, row.baseAsset),
    total: amount(row.total, row.quoteAsset),
    averagePrice: amount(row.averagePrice, row.quoteAsset),
  };
};

/** True when a traded order has no figure at all to show. */
export const hasNoFigures = (figures: TradeFigures): boolean =>
  figures.quantity === null && figures.total === null && figures.averagePrice === null;

/** An order that ended this long after its signal says so: a manual bot's order waits for its owner, and the row says when it ended. */
export const END_MOMENT_GAP_MS = 60_000;

/** Whether the row also prints the moment its order ended: only a traded order, and only when that is clearly later than the signal. */
export const showsEndMoment = (row: BotTradeRow): boolean => {
  if (!TRADED.has(row.status) || row.completedAt === null) return false;
  const gap = Date.parse(row.completedAt) - Date.parse(row.signalAt);
  return Number.isFinite(gap) && gap >= END_MOMENT_GAP_MS;
};
