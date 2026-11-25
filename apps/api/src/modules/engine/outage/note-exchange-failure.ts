import { OrderModel } from '../../../platform/db/models.js';
import {
  ORDER_MAX_EXCHANGE_FAILURES,
  ORDER_MAX_SENDS,
  OUTAGE_RETRY_DELAYS_MS,
  RECHECK_AFTER_MS,
} from '../engine.constants.js';
import type { ExecutionContext, OrderRecord } from '../execution/execution-context.js';
import { rescheduleOrder } from '../execution/order-writes.js';
import { holdOrder } from './hold-order.js';

/** Whether an order has failed against the exchange, or been sent, as often as one order may for one decision. */
export const hasFailedTooOften = (
  order: Pick<OrderRecord, 'exchangeFailures' | 'attempts' | 'attemptsAtRenewal'>,
): boolean =>
  (order.exchangeFailures ?? 0) >= ORDER_MAX_EXCHANGE_FAILURES ||
  order.attempts - (order.attemptsAtRenewal ?? 0) >= ORDER_MAX_SENDS;

/**
 * When an order is looked at again after its own step failed: a wait that grows with how often it failed, so an order the exchange keeps
 * refusing goes AFTER the others of its market, which then show that trading works.
 */
export const waitAfterFailures = (failures: number): number =>
  OUTAGE_RETRY_DELAYS_MS[Math.min(Math.max(failures, 1), OUTAGE_RETRY_DELAYS_MS.length) - 1] ??
  RECHECK_AFTER_MS;

/**
 * One order's own step found the exchange not answering (docs/engine.md, ADR-7). The market is told, and when this failure is the one that
 * started or carried on a series, it counts against this order. An order that was NOT sent and has failed as often as one may waits for its
 * owner; one that MAY EXIST stays `submitted` - it can only be asked about.
 */
export const noteExchangeFailure = async ({
  order,
  status,
  retryAfterMs,
  ctx,
}: {
  /** The order in the state it is in NOW. */
  order: OrderRecord;
  status: 'pending' | 'submitted';
  retryAfterMs?: number | undefined;
  ctx: ExecutionContext;
}): Promise<void> => {
  const counts = await ctx.market.failed(retryAfterMs);
  const failures = (order.exchangeFailures ?? 0) + (counts ? 1 : 0);
  if (counts) {
    await OrderModel.updateOne({ _id: order._id }, { $inc: { exchangeFailures: 1 } });
  }
  if (status === 'pending' && failures >= ORDER_MAX_EXCHANGE_FAILURES) {
    await holdOrder(order, 'exchange_failures', ctx);
    return;
  }
  await rescheduleOrder(order, status, new Date(ctx.now().getTime() + waitAfterFailures(failures)));
};
