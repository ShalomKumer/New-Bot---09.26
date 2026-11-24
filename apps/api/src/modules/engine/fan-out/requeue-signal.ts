import type { Types } from 'mongoose';
import { SignalModel } from '../../../platform/db/models.js';
import { SIGNAL_REQUEUE_DELAY_MS } from '../engine.constants.js';

/**
 * Puts a signal this worker claimed back to `pending`, to be claimed again after a short wait: it must not be fanned out while an earlier
 * signal of its strategy is still open (a proposal that replaces another one has to see the earlier signal first). The attempt this claim
 * counted is given back, so waiting for another signal never uses up the signal's attempts.
 *
 * One update, guarded by who holds it: a worker that stalled past its lock and lost the signal to another cannot put it back under the new
 * holder. The claim skips the signal until `nextClaimAt`, so other strategies' signals are claimed meanwhile and nothing spins on this one.
 */
export const requeueSignal = async ({
  signalId,
  workerId,
  now,
}: {
  signalId: Types.ObjectId;
  workerId: string;
  now: () => Date;
}): Promise<boolean> => {
  const result = await SignalModel.updateOne(
    { _id: signalId, status: 'processing', lockedBy: workerId },
    {
      $set: {
        status: 'pending',
        nextClaimAt: new Date(now().getTime() + SIGNAL_REQUEUE_DELAY_MS),
      },
      $unset: { lockedAt: 1, lockedBy: 1 },
      $inc: { attempts: -1 },
    },
  );
  return result.modifiedCount === 1;
};
