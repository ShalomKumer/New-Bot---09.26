import type { Types } from 'mongoose';
import type { BotTradeCounts, ExchangeNetwork, OrderSide, OrderStatus } from '@app/shared';
import { OrderModel } from '../../platform/db/models.js';

/** A bot with no orders. */
export const NO_TRADES: BotTradeCounts = {
  confirmedBuys: 0,
  confirmedSells: 0,
  unconfirmed: 0,
  didNotTrade: 0,
  waiting: 0,
};

/** How many orders of one status and one side there are. */
export interface StatusCount {
  readonly status: OrderStatus;
  readonly side: OrderSide;
  readonly count: number;
}

/** The counts of two bots, added. */
export const addTradeCounts = (a: BotTradeCounts, b: BotTradeCounts): BotTradeCounts => ({
  confirmedBuys: a.confirmedBuys + b.confirmedBuys,
  confirmedSells: a.confirmedSells + b.confirmedSells,
  unconfirmed: a.unconfirmed + b.unconfirmed,
  didNotTrade: a.didNotTrade + b.didNotTrade,
  waiting: a.waiting + b.waiting,
});

/**
 * Sorts the orders of a bot by what the site can say of each. Only a confirmed order is a trade; an `unconfirmed` one is counted apart and is
 * never "failed" (it was sent and may have traded, ADR-9); what was refused, never sent or skipped traded nothing; the rest is not over.
 */
export const tradeCountsOf = (rows: readonly StatusCount[]): BotTradeCounts => {
  let counts = NO_TRADES;
  for (const { status, side, count } of rows) {
    switch (status) {
      case 'filled':
      case 'partially_filled':
        counts = addTradeCounts(
          counts,
          side === 'buy'
            ? { ...NO_TRADES, confirmedBuys: count }
            : { ...NO_TRADES, confirmedSells: count },
        );
        break;
      case 'unconfirmed':
        counts = addTradeCounts(counts, { ...NO_TRADES, unconfirmed: count });
        break;
      case 'rejected':
      case 'failed':
      case 'skipped':
        counts = addTradeCounts(counts, { ...NO_TRADES, didNotTrade: count });
        break;
      case 'pending':
      case 'submitted':
      case 'held':
        counts = addTradeCounts(counts, { ...NO_TRADES, waiting: count });
        break;
    }
  }
  return counts;
};

/** The orders of one bot on one network, counted by status and side in the database. */
export const countTrades = async (
  connectionId: Types.ObjectId,
  network: ExchangeNetwork,
): Promise<BotTradeCounts> => {
  const rows = await OrderModel.aggregate<{
    _id: { status: OrderStatus; side: OrderSide };
    count: number;
  }>([
    { $match: { connectionId, network } },
    { $group: { _id: { status: '$status', side: '$side' }, count: { $sum: 1 } } },
  ]);
  return tradeCountsOf(rows.map((row) => ({ ...row._id, count: row.count })));
};
