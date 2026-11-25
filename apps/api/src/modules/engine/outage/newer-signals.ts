import type { Types } from 'mongoose';
import { SignalModel } from '../../../platform/db/models.js';

/** A signal's place among its strategy's signals: when it was received, ties by its id - the order a bot's orders run in. */
export interface SignalPlace {
  readonly strategyId: Types.ObjectId;
  readonly signalId: Types.ObjectId;
  readonly signalReceivedAt: Date;
}

/** Signals of the strategy that came after this one. */
const after = ({ strategyId, signalId, signalReceivedAt }: SignalPlace) => ({
  botId: strategyId,
  $or: [
    { receivedAt: { $gt: signalReceivedAt } },
    { receivedAt: signalReceivedAt, _id: { $gt: signalId } },
  ],
});

/** The newest signal of the strategy that came after this one, whatever became of it, or null. */
export const newestSignalAfter = (place: SignalPlace) =>
  SignalModel.findOne(after(place)).sort({ receivedAt: -1, _id: -1 }).select('action').lean();

/**
 * The newest signal after this one whose fan-out is over (`completed`, or `failed` for good), or null. Its orders and proposals are written, so
 * an older action it wrote nothing against can be judged by it.
 */
export const newestSettledSignalAfter = (place: SignalPlace) =>
  SignalModel.findOne({ ...after(place), status: { $in: ['completed', 'failed'] } })
    .sort({ receivedAt: -1, _id: -1 })
    .select('action')
    .lean();

/**
 * The earliest signal of a strategy whose fan-out is not over yet (`pending` or `processing`), or null; `except` names the one being fanned out
 * right now. Until it is over, its order or proposal may be missing, so no action from it on is judged.
 */
export const earliestOpenSignal = (strategyId: Types.ObjectId, except?: Types.ObjectId) =>
  SignalModel.findOne({
    botId: strategyId,
    status: { $in: ['pending', 'processing'] },
    ...(except === undefined ? {} : { _id: { $ne: except } }),
  })
    .sort({ receivedAt: 1, _id: 1 })
    .select('receivedAt')
    .lean();
