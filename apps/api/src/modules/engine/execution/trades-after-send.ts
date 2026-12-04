import { OrderModel } from '../../../platform/db/models.js';
import { lastSendOf, type ExecutionContext, type OrderRecord } from './execution-context.js';

/**
 * How far before the send a record of the bot may have been last written and still be the record of a trade of the window: the record learns
 * its exchange number from the exchange's answer, so it is written AFTER the trade, and the margin covers the clocks of the two sides.
 */
const RECORD_MARGIN_MS = 5 * 60_000;

/**
 * What the account's trades say about an order whose answer was lost and which the exchange cannot find by our id:
 * - `none`: no trade that could be it (and the list is whole): the order does not exist, so it may be sent again;
 * - `match`: a trade that may be it, or a list that is not whole: it MAY exist, so it is never sent again;
 * - `unreadable`: the trades could not be read (`error` is the adapter's): nothing is known, and nothing is sent.
 */
export type TradeVerdict =
  | { readonly kind: 'none' }
  | { readonly kind: 'match' }
  | { readonly kind: 'unreadable'; readonly error: unknown };

/**
 * Reads the trades of the order's sub-account from the time of its last send (docs/engine.md, ADR-9) and says whether one may be the order.
 * "May be": the same symbol (asked of the exchange) and the SAME SIDE as the order, whatever the quantity - a partial fill, or any size, is
 * still a trade this order could have made - and not a trade the bot has already recorded as the end of one of its orders (`exchangeOrderId`
 * of an order of the same sub-account AND the same symbol, written no earlier than the window), because that one is accounted for. An exchange
 * numbers its orders for each symbol, and a testnet that was reset starts its numbers again, so a number alone is not enough: a record of
 * another symbol, or one that was last written long before the send, cannot be the end of a trade of this window. A list that is only a full page is a match: the trades that are
 * not in it cannot be ruled out. Wrongly saying `match` costs an order that is not sent (its owner is told to look); wrongly saying `none`
 * would send a second order, so every doubt is `match`.
 *
 * Only the adapter's own failure is `unreadable`. A failure to read the bot's own records is NOT caught: it rises, the step ends, and the
 * order stays `submitted` and is asked about again - it is never turned into "none".
 */
export const lookForTradeOfOrder = async (
  order: OrderRecord,
  ctx: Pick<ExecutionContext, 'adapter' | 'credentials'>,
): Promise<TradeVerdict> => {
  let answer;
  try {
    answer = await ctx.adapter.getTradesSince(ctx.credentials, order.symbol, lastSendOf(order));
  } catch (error) {
    return { kind: 'unreadable', error };
  }
  if (!answer.complete) return { kind: 'match' };

  const sameSide = answer.trades.filter((trade) => trade.side === order.side);
  if (sameSide.length === 0) return { kind: 'none' };

  const ids = [...new Set(sameSide.map((trade) => trade.exchangeOrderId))];
  const recorded = await OrderModel.find({
    exchange: order.exchange,
    network: order.network,
    accountExchangeUid: order.accountExchangeUid,
    symbol: order.symbol,
    exchangeOrderId: { $in: ids },
    updatedAt: { $gte: new Date(lastSendOf(order).getTime() - RECORD_MARGIN_MS) },
  })
    .select('exchangeOrderId')
    .lean();
  const known = new Set(recorded.map((other) => other.exchangeOrderId));
  return ids.some((id) => !known.has(id)) ? { kind: 'match' } : { kind: 'none' };
};
