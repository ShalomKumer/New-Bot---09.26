import type { SignalAction } from './signal.js';

/**
 * A strategy's history of signals, as the API answers it (`GET /api/bots/:id/signals`, docs/design/data-pages.md, "The strategy's page and its
 * history"). Facts only: when the site received an alert, what it said, and the price that came with it. No result, no percent and no state of
 * what became of the signal for anybody - the alert is the same for everyone, and what it did for a person is in their own orders.
 */

/** How many signals one page holds; the API never answers with more. */
export const STRATEGY_SIGNALS_PAGE_SIZE = 20;

/**
 * One signal. `symbol` is the pair the strategy had when the alert arrived: the operator can change a strategy's pair, so a row says its own
 * and the page names it when it differs from the strategy's present one. `price` is the alert's price as TradingView wrote it (a decimal
 * string, never a number) - the price that came with the alert, not the price any order was filled at.
 */
export interface StrategySignalRow {
  readonly id: string;
  readonly action: SignalAction;
  readonly symbol: string;
  readonly price: string;
  /** When the site received the alert, as an ISO moment. */
  readonly receivedAt: string;
}

/** How many signals the strategy sent since it was published, by side, and when the last one came. `lastAt` is `null` before the first. */
export interface StrategySignalsSummary {
  readonly total: number;
  readonly buys: number;
  readonly sells: number;
  readonly lastAt: string | null;
}

/**
 * One page, newest first. `nextCursor` is `null` on the last page. `summary` comes with the first page only (`null` after it), so a count the
 * page printed does not move while the person keeps pressing "show more".
 */
export interface StrategySignalsPage {
  readonly signals: readonly StrategySignalRow[];
  readonly nextCursor: string | null;
  readonly summary: StrategySignalsSummary | null;
}
