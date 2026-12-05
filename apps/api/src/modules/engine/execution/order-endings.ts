import type { FailureKind, OrderSkipReason } from '@app/shared';
import { enqueueMail } from '../../mail-outbox/enqueue-mail.js';
import { markBalanceDue } from '../balance-reader/mark-balance-due.js';
import {
  ORDER_UNCONFIRMED_REASONS,
  type OrderUnconfirmedReason,
} from '../../mail-outbox/outbox-kinds.js';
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

/** Why an order that was sent ended with its result never learned: the three its owner is told about, and the skip reasons of a bot that can no longer be asked. */
export type UnconfirmedReason = OrderUnconfirmedReason | OrderSkipReason;

const isMailedReason = (reason: UnconfirmedReason): reason is OrderUnconfirmedReason =>
  (ORDER_UNCONFIRMED_REASONS as readonly string[]).includes(reason);

/**
 * An order that WAS sent, and what became of it was never learned. The record says so - it never says "no trade" when there may have been
 * one - and it is logged at error level and put on the record, because someone's account may hold a trade nobody has confirmed. Its owner is
 * told by a mail put in the outbox (docs/engine.md, ADR-9), only by the step that wrote the ending, and only for a reason that is the system's:
 * a bot that was deleted, moved or stopped by its owner needs no mail about the order it had in flight. The bot's balance is marked due in every case.
 */
export const endUnconfirmed = async (
  order: OrderRecord,
  reason: UnconfirmedReason,
  ctx: Pick<ExecutionContext, 'logger' | 'audit' | 'now'>,
): Promise<Written> => {
  const at = ctx.now();
  const written = await endOrder(order, 'submitted', { status: 'unconfirmed', error: reason }, at);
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
    // It may have traded, so what the sub-account holds may have changed: the balance is read again now (never throws, so never the ending's failure).
    await markBalanceDue({ connectionId: order.connectionId, now: at, logger: ctx.logger });
    if (isMailedReason(reason)) {
      await enqueueMail(
        {
          kind: 'order_unconfirmed',
          userId: order.userId,
          orderId: order._id,
          reason,
          occurredAt: at,
        },
        { logger: ctx.logger },
      );
    }
  }
  return written;
};
