import type { PlacedOrder } from '../../../exchanges/exchange-order.types.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import { markBalanceDue } from '../balance-reader/mark-balance-due.js';
import { RECHECK_AFTER_MS, UNCONFIRMED_AFTER_MS } from '../engine.constants.js';
import { unconfirmedSince, type ExecutionContext, type OrderRecord } from './execution-context.js';
import { auditOrderEnded } from './order-audit.js';
import { endUnconfirmed } from './order-endings.js';
import { rescheduleOrder, settleOrder, statusOfPlaced } from './order-writes.js';

/**
 * Records what the exchange says about an order we sent (a reply to the placement, or the answer to "do you have the order with our id?").
 * A final state is written: filled, partly filled, or - closed with nothing filled - rejected. An order the exchange still has open is not
 * over: it is asked about again soon, and ends `unconfirmed` if it stays open far too long. A traded order stamps the bot's last trade and marks its
 * balance due for the reader (ADR-13).
 */
export const settlePlaced = async (
  order: OrderRecord,
  placed: PlacedOrder,
  ctx: ExecutionContext,
): Promise<void> => {
  const now = ctx.now();
  const status = statusOfPlaced(placed);

  if (status === null) {
    if (now.getTime() - unconfirmedSince(order).getTime() >= UNCONFIRMED_AFTER_MS) {
      await endUnconfirmed(order, 'still_open', ctx);
      return;
    }
    await rescheduleOrder(order, 'submitted', new Date(now.getTime() + RECHECK_AFTER_MS));
    return;
  }

  if (!(await settleOrder(order, placed, status, now))) {
    ctx.logger.warn(
      { orderId: order._id.toString() },
      'An order moved while its result was being written',
    );
    return;
  }
  ctx.logger.info({ orderId: order._id.toString(), status }, 'Order settled');

  if (status === 'rejected') {
    auditOrderEnded({
      audit: ctx.audit,
      order,
      action: 'connection.order_failed',
      status,
      reason: 'closed_unfilled',
    });
    // The order may have sat open first, with its funds locked (the free balance read in that time is low), and they are free again: read it again.
    await markBalanceDue({ connectionId: order.connectionId, now, logger: ctx.logger });
    return;
  }
  // One write for both: the bot traded, and what its sub-account holds is not what the balance reader last read, so the reading is due now (ADR-13).
  await ConnectionModel.updateOne(
    { _id: order.connectionId },
    { $set: { lastTradeAt: now, 'account.balanceDueAt': now } },
  );
};
