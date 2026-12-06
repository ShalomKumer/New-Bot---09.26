import type { Types } from 'mongoose';
import { BOT_TRADES_PAGE_SIZE, type BotTradesPage, type ExchangeNetwork } from '@app/shared';
import { cursorAfter, type TimeIdPlace } from '../../platform/pagination/time-id-cursor.js';
import { OrderModel } from '../orders/order.model.js';
import { TRADE_FIELDS, rowOf, type StoredTrade } from './trade-row.js';

/**
 * One page of a bot's orders, newest signal first, and the cursor of the next page (`null` on the last). The read is scoped by the bot AND its
 * owner, so a cursor made for another bot's list finds nothing of that bot even if it were guessed.
 */
export const readTradesPage = async (
  bot: {
    readonly id: Types.ObjectId;
    readonly ownerId: Types.ObjectId;
    readonly accountUid: string;
    readonly network: ExchangeNetwork;
  },
  after: TimeIdPlace | null,
): Promise<BotTradesPage> => {
  const scope = { connectionId: bot.id, userId: bot.ownerId };
  const filter =
    after === null
      ? scope
      : {
          ...scope,
          $or: [
            { signalReceivedAt: { $lt: after.at } },
            { signalReceivedAt: after.at, _id: { $lt: after.id } },
          ],
        };

  // One more than a page: whether it comes back tells if there is a next page, without a second query.
  const found = await OrderModel.find(filter, TRADE_FIELDS)
    .sort({ signalReceivedAt: -1, _id: -1 })
    .limit(BOT_TRADES_PAGE_SIZE + 1)
    .lean<StoredTrade[]>();

  const page = found.slice(0, BOT_TRADES_PAGE_SIZE);
  const lastOfPage = page.at(-1);
  const hasMore = found.length > BOT_TRADES_PAGE_SIZE && lastOfPage !== undefined;
  return {
    trades: page.map((order) => rowOf(order, { accountUid: bot.accountUid, network: bot.network })),
    nextCursor: hasMore
      ? cursorAfter({ at: lastOfPage.signalReceivedAt, id: lastOfPage._id })
      : null,
  };
};
