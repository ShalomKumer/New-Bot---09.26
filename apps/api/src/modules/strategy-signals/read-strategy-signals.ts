import type { Types } from 'mongoose';
import { STRATEGY_SIGNALS_PAGE_SIZE, type StrategySignalRow } from '@app/shared';
import { cursorAfter, type TimeIdPlace } from '../../platform/pagination/time-id-cursor.js';
import { SignalModel } from '../signals/signal.model.js';

/** What is read of a signal: an inclusion list, so a field added to the model later is never read, let alone answered. */
const READ_FIELDS = { action: 1, symbol: 1, price: 1, receivedAt: 1 } as const;

/** One signal as the API answers it: named fields only, never the alert's raw payload, an error, the fingerprint or the worker's lock. */
const rowOf = (signal: {
  readonly _id: Types.ObjectId;
  readonly action: 'buy' | 'sell';
  readonly symbol: string;
  readonly price: string;
  readonly receivedAt: Date;
}): StrategySignalRow => ({
  id: signal._id.toHexString(),
  action: signal.action,
  symbol: signal.symbol,
  price: signal.price,
  receivedAt: signal.receivedAt.toISOString(),
});

/** One page of a strategy's signals, newest first, and the cursor of the next page (`null` on the last). */
export const readSignalsPage = async (
  strategyId: Types.ObjectId,
  after: TimeIdPlace | null,
): Promise<{ readonly signals: StrategySignalRow[]; readonly nextCursor: string | null }> => {
  const filter =
    after === null
      ? { botId: strategyId }
      : {
          botId: strategyId,
          $or: [
            { receivedAt: { $lt: after.at } },
            { receivedAt: after.at, _id: { $lt: after.id } },
          ],
        };

  // One more than a page: whether it comes back tells if there is a next page, without a second query.
  const found = await SignalModel.find(filter, READ_FIELDS)
    .sort({ receivedAt: -1, _id: -1 })
    .limit(STRATEGY_SIGNALS_PAGE_SIZE + 1)
    .lean();

  const page = found.slice(0, STRATEGY_SIGNALS_PAGE_SIZE);
  const lastOfPage = page.at(-1);
  const hasMore = found.length > STRATEGY_SIGNALS_PAGE_SIZE && lastOfPage !== undefined;
  return {
    signals: page.map(rowOf),
    nextCursor: hasMore ? cursorAfter({ at: lastOfPage.receivedAt, id: lastOfPage._id }) : null,
  };
};
