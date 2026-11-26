import { OrderModel } from '../../../platform/db/models.js';
import { RECHECK_AFTER_MS } from '../engine.constants.js';
import type { ExecutionContext, OrderRecord } from '../execution/execution-context.js';
import { rescheduleOrder } from '../execution/order-writes.js';
import { compactBot } from './compact-bot.js';
import { disposeWaiting } from './dispose-waiting.js';

/**
 * An order that was sent, waited through an outage, and was then proved not to exist: before it is ever sent again, it is judged like every
 * order that waited - first the alerts that came meanwhile settle it (the other side cancels it, the same side replaces it), then the release
 * rules (`disposeWaiting`). It sends nothing: a released order goes out on a later step, with every check of a send.
 */
export const settleReturned = async (order: OrderRecord, ctx: ExecutionContext): Promise<void> => {
  await compactBot({
    connectionId: order.connectionId,
    marketAnswers: false,
    now: ctx.now(),
    logger: ctx.logger,
  });
  const left = await OrderModel.findOne({ _id: order._id, status: 'pending' }).lean();
  if (left === null) return;
  const disposal = await disposeWaiting(
    left,
    {
      startedAt: left.outageStartedAt,
      downSince: undefined,
      unwatched: undefined,
      recoveringSince: ctx.now(),
    },
    ctx,
  );
  if (disposal === 'deferred') {
    await rescheduleOrder(left, 'pending', new Date(ctx.now().getTime() + RECHECK_AFTER_MS));
  }
};
