import { SignalModel } from '../../../platform/db/models.js';
import { SIGNAL_MAX_ATTEMPTS } from '../engine.constants.js';

/**
 * Takes the oldest pending signal for this worker, in ONE atomic update (`pending` -> `processing`): two workers that ask at the same
 * moment get two different signals, or one gets nothing. The attempt is counted at the claim, so a signal that kills its worker every time
 * cannot be taken forever (`SIGNAL_MAX_ATTEMPTS`, enforced here and by the reaper).
 *
 * It does not keep a strategy's signals apart: an order is run only after every earlier signal of its strategy is over
 * (`execution/signal-order-gate.ts`), which holds however many workers claim.
 */
export const claimNextSignal = async ({ workerId, now }: { workerId: string; now: () => Date }) =>
  SignalModel.findOneAndUpdate(
    { status: 'pending', attempts: { $lt: SIGNAL_MAX_ATTEMPTS } },
    { $set: { status: 'processing', lockedAt: now(), lockedBy: workerId }, $inc: { attempts: 1 } },
    { sort: { receivedAt: 1, _id: 1 }, returnDocument: 'after' },
  );
