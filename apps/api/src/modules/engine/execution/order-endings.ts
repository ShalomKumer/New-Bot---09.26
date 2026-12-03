import type { FailureKind, OrderSkipReason } from '@app/shared';
import { enqueueMail } from '../../mail-outbox/enqueue-mail.js';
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
 * exchange refused it). Logged and put on the record. A BUY that failed for lack of dollars is also told to its owner, by a mail put in the
 * outbox (docs/engine.md, ADR-8): the signal was real, and the bot did not buy. A sell never is - an account with no coin to sell has lost nothing.
 */
export const failOrder = async (
  order: OrderRecord,
  from: From,
  ending: { status: 'failed' | 'rejected'; failureKind: FailureKind; error?: string },
  ctx: Pick<ExecutionContext, 'logger' | 'audit' | 'now'>,
): Promise<Written> => {
  const at = ctx.now();
  const written = await endOrder(order, from, ending, at);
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
    // Written once: only the step that wrote the ending gets here, and the mail's key is the order, so a repeat is no second mail.
    if (ending.failureKind === 'insufficient_balance' && order.side === 'buy') {
      await enqueueMail(
        { kind: 'buy_failed_no_funds', userId: order.userId, orderId: order._id, occurredAt: at },
        { logger: ctx.logger },
      );
    }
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
