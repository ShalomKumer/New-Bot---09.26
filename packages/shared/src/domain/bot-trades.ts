import type { ExchangeNetwork } from './exchange.js';
import type { FailureKind, OrderSide, OrderSkipReason, OrderStatus } from './order.js';

/**
 * The list of a bot's trades, as the API answers it (`GET /api/bot-trades/:id`, docs/design/data-pages.md, "The bot page"): one row for each ORDER
 * the bot made, newest signal first. Facts only - what the order was, what became of it, and what the exchange reported - with no result, no
 * percent and no word of gain or loss (H1). A proposal that was skipped never became an order and is not a row (docs/engine.md, ADR-12).
 */

/** How many trades one page holds; the API never answers with more. */
export const BOT_TRADES_PAGE_SIZE = 20;

/**
 * One order of a bot. Every amount is a decimal STRING as the exchange reported it - never a number - and `null` when it is not recorded
 * (an order that never traded, or a row from before the coins were written): `null` is never shown as zero.
 *
 * The quantity and the total are the exchange's own figures for the fill, BEFORE commissions (a commission is not in a row; the bot's numbers
 * take them off), so a row and the bot's result are two different things and the page says so.
 */
export interface BotTradeRow {
  readonly id: string;
  readonly side: OrderSide;
  readonly status: OrderStatus;
  readonly symbol: string;
  /** When the alert came (ISO): the order's place in the list. */
  readonly signalAt: string;
  /** When the order ended on the exchange (ISO); `null` while it has not. For a manual bot it is later than `signalAt` by the time the owner took. */
  readonly completedAt: string | null;
  /** The coin traded and the coin it was paid in, as the exchange's own rules named them when the order was sent. */
  readonly baseAsset: string | null;
  readonly quoteAsset: string | null;
  /** What the exchange filled, in the base coin, before commissions. */
  readonly quantity: string | null;
  /** What the filled quantity cost (a buy) or brought (a sell), in the quote coin, before commissions. */
  readonly total: string | null;
  /** The exchange's average price of the fill, in the quote coin. */
  readonly averagePrice: string | null;
  /** Why an order that was sent or tried ended as `failed` or `rejected` - a closed list, never the exchange's text. */
  readonly failureKind: FailureKind | null;
  /** Why an order that never went out was `skipped` - a closed list. */
  readonly skipReason: OrderSkipReason | null;
  /**
   * The label of the sub-account the order was made for, ONLY when it is not the one the bot is on now (the bot was moved since): the exchange's
   * own id of the account never leaves the server, so the API decides which row differs. `null` for every row of the present account.
   */
  readonly otherAccountLabel: string | null;
  /**
   * The market the order was made on, ONLY when it is not the one the bot is on now (a bot's key can be replaced by one of the other market):
   * play money and real money are never mixed in one list without a word, so the row says which it is. `null` for every row of the present market.
   */
  readonly otherNetwork: ExchangeNetwork | null;
}

/** One page, newest first. `nextCursor` is `null` on the last page. */
export interface BotTradesPage {
  readonly trades: readonly BotTradeRow[];
  readonly nextCursor: string | null;
}
