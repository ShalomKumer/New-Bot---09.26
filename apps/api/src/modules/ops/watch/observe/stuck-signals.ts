import { SignalModel } from '../../../signals/signal.model.js';
import { SIGNAL_STUCK_AFTER_MS } from '../../ops.constants.js';
import type { Problem } from '../problem.types.js';

/** Signals that arrived long ago and are still waiting or being worked on: a worker that passes and does not move them. */
export const observeStuckSignals = async (now: Date): Promise<Problem[]> => {
  const count = await SignalModel.countDocuments({
    status: { $in: ['pending', 'processing'] },
    receivedAt: { $lt: new Date(now.getTime() - SIGNAL_STUCK_AFTER_MS) },
  });
  return count > 0 ? [{ kind: 'signals_stuck', count }] : [];
};
