import type { FailureKind, OrderSkipReason } from '@app/shared';
import type { ExecutionContext, OrderRecord } from './execution-context.js';
import { auditOrderEnded } from './order-audit.js';
import { endOrder } from './order-writes.js';

/** The states an order can end from. */
type From = 'pending' | 'submitted' | 'held';

/** Whether the ending was written (false: the order was moved or erased meanwhile, and nothing more is done for it). */
type Written = boolean;

/**
 * An order that never ran, for a reason of ours (`OrderSkipReason`). It was not sent, so nothing needs asking. Logged, not audited:
 * nobody's bot changed - the order simply did not apply any more.
 */
export const skipOrder = async (
  order: OrderRecord,
  from: From,
  reason: OrderSkipReason,
  ctx: Pick<ExecutionContext, 'logger' | 'now'>,
  /** The signal that closed it, for an order that waited (`cancelled_out`, `replaced`). */
  closedBy?: OrderRecord['signalId'],
): Promise<Written> => {
  const written = await endOrder(
    order,
    from,
    { status: 'skipped', skipReason: reason, ...(closedBy === undefined ? {} : { closedBy }) },
    ctx.now(),
  );
  if (written) ctx.logger.info({ orderId: order._id.toString(), reason }, 'Order skipped');
  return written;
};

/**
 * An order that ended without trading, with a failure kind of ours: `failed` (we did not send it, or ran out of tries) or `rejected` (the
 * exchange refused it). Logged and put on the record.
 */
export const failOrder = async (
  order: OrderRecord,
  from: From,
  ending: { status: 'failed' | 'rejected'; failureKind: FailureKind; error?: string },
  ctx: Pick<ExecutionContext, 'logger' | 'audit' | 'now'>,
): Promise<Written> => {
  const written = await endOrder(order, from, ending, ctx.now());
  if (written) {
    ctx.logger.warn(
      { orderId: order._id.toString(), status: ending.status, kind: ending.failureKind },
      'Order ended without trading',
    );
    auditOrderEnded({
      audit: ctx.audit,
      order,
      action: 'connection.order_failed',
      status: ending.status,
      reason: ending.error ?? ending.failureKind,
    });
  }
  return written;
};

/**
 * An order that WAS sent, and what became of it was never learned. The record says so - it never says "no trade" when there may have been
 * one - and it is logged at error level and put on the record, because someone's account may hold a trade nobody has confirmed.
 */
export const endUnconfirmed = async (
  order: OrderRecord,
  reason: string,
  ctx: Pick<ExecutionContext, 'logger' | 'audit' | 'now'>,
): Promise<Written> => {
  const written = await endOrder(
    order,
    'submitted',
    { status: 'unconfirmed', error: reason },
    ctx.now(),
  );
  if (written) {
    ctx.logger.error(
      { orderId: order._id.toString(), reason },
      'An order was sent and its result was never confirmed',
    );
    auditOrderEnded({
      audit: ctx.audit,
      order,
      action: 'connection.order_unconfirmed',
      status: 'unconfirmed',
      reason,
    });
  }
  return written;
};
