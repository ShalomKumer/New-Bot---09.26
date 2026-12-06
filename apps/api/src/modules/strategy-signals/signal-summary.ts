import type { Types } from 'mongoose';
import type { StrategySignalsSummary } from '@app/shared';
import { SignalModel } from '../signals/signal.model.js';

/**
 * The counters of a strategy's history: how many signals it sent, how many of them buys and sells, and when the last came. Every recorded
 * signal counts, whatever became of it for any subscriber: the strategy sent it. A side with none is `0` here and "אין עדיין" on the page.
 */
export const summaryOfStrategy = async (
  strategyId: Types.ObjectId,
): Promise<StrategySignalsSummary> => {
  const groups = await SignalModel.aggregate<{
    readonly _id: string;
    readonly count: number;
    readonly last: Date;
  }>([
    { $match: { botId: strategyId } },
    { $group: { _id: '$action', count: { $sum: 1 }, last: { $max: '$receivedAt' } } },
  ]);

  let buys = 0;
  let sells = 0;
  let last: Date | null = null;
  for (const group of groups) {
    if (group._id === 'buy') buys = group.count;
    if (group._id === 'sell') sells = group.count;
    if (last === null || group.last > last) last = group.last;
  }
  return { total: buys + sells, buys, sells, lastAt: last === null ? null : last.toISOString() };
};
