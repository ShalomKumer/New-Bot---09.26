import type { Logger } from '../../../platform/logger.js';
import { SignalModel } from '../../../platform/db/models.js';
import { SIGNAL_LOCK_MS, SIGNAL_MAX_ATTEMPTS } from '../engine.constants.js';

/**
 * Gives back every signal left `processing` past its lock (the worker that claimed it died or hung): to `pending` while it has attempts
 * left, to `failed` - with a reason of ours - when it has none, and a failed one is logged at error level, because nobody traded it.
 * A fan-out is safe to run again: its orders are upserts on a unique pair.
 *
 * Orders need no reaper: no process holds an order. The bot's own lock expires on its own, and a `submitted` order is picked up again when
 * its time comes (`execution/`).
 */
export const reapStuckSignals = async ({
  now,
  logger,
}: {
  now: () => Date;
  logger: Logger;
}): Promise<{ requeued: number; failed: number }> => {
  const current = now();
  const stuck = {
    status: 'processing' as const,
    lockedAt: { $lt: new Date(current.getTime() - SIGNAL_LOCK_MS) },
  };

  const exhausted = await SignalModel.find({ ...stuck, attempts: { $gte: SIGNAL_MAX_ATTEMPTS } })
    .select('_id botId')
    .lean();
  let failed = 0;
  for (const signal of exhausted) {
    // Guarded again: it may have been given back and claimed between the read and this write.
    const result = await SignalModel.updateOne(
      { _id: signal._id, ...stuck, attempts: { $gte: SIGNAL_MAX_ATTEMPTS } },
      {
        $set: { status: 'failed', error: 'attempts_exhausted', processedAt: current },
        $unset: { lockedAt: 1, lockedBy: 1 },
      },
    );
    if (result.modifiedCount === 1) {
      failed += 1;
      logger.error(
        { signalId: signal._id.toString(), strategyId: signal.botId.toString() },
        'A signal ran out of attempts and was not traded for anyone',
      );
    }
  }

  const requeued = await SignalModel.updateMany(
    { ...stuck, attempts: { $lt: SIGNAL_MAX_ATTEMPTS } },
    { $set: { status: 'pending' }, $unset: { lockedAt: 1, lockedBy: 1 } },
  );
  return { requeued: requeued.modifiedCount, failed };
};
