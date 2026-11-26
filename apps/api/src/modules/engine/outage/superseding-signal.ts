import type { Types } from 'mongoose';
import { UNFINISHED_ORDER_STATUSES } from '@app/shared';
import { OrderModel, ProposalModel } from '../../../platform/db/models.js';
import { earliestOpenSignal, nextSignalAfter, type SignalPlace } from './newer-signals.js';

/**
 * The alert that came right after a waiting order's own and closes it by itself, or null. Alerts decide in their order, so:
 * - while ANY signal of the strategy is still being fanned out, nothing is decided: its order or proposal may be missing;
 * - if the next alert left an action of this bot that is still open (an order not over, one that waits, a waiting proposal), the two are
 *   settled together by the compaction, never by this;
 * - otherwise it wrote nothing that can settle the order (its bot was paused then, say), or what it wrote is over: it closes the order.
 */
export const supersedingSignal = async (
  order: SignalPlace & { readonly connectionId: Types.ObjectId },
) => {
  if ((await earliestOpenSignal(order.strategyId, order.signalId)) !== null) return null;
  const next = await nextSignalAfter(order);
  if (next === null) return null;
  const pair = { signalId: next._id, connectionId: order.connectionId };
  const open =
    (await OrderModel.exists({
      ...pair,
      status: { $in: [...UNFINISHED_ORDER_STATUSES, 'held'] },
    })) !== null || (await ProposalModel.exists({ ...pair, state: 'waiting' })) !== null;
  return open ? null : next;
};
