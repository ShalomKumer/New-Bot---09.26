import type { Types } from 'mongoose';
import { SignalModel } from '../../../platform/db/models.js';

/**
 * True while an EARLIER signal of the same strategy is not over (still `pending` or `processing`): its orders may not exist yet, so an order
 * of a later signal must wait. Without this a sell could go out before the buy it closes had even been written for that bot.
 *
 * The earlier signal is the one received first, ties broken by the order the signals were made in - the same order a bot's orders run in.
 * A signal that ended `failed` (it ran out of attempts) no longer holds anything back.
 *
 * It is read by the execution, not by the claim, so it holds however many workers claim signals at once.
 */
export const hasEarlierOpenSignal = async ({
  strategyId,
  signalId,
  signalReceivedAt,
}: {
  strategyId: Types.ObjectId;
  signalId: Types.ObjectId;
  signalReceivedAt: Date;
}): Promise<boolean> =>
  (await SignalModel.exists({
    botId: strategyId,
    status: { $in: ['pending', 'processing'] },
    $or: [
      { receivedAt: { $lt: signalReceivedAt } },
      { receivedAt: signalReceivedAt, _id: { $lt: signalId } },
    ],
  })) !== null;
