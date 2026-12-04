import type { HeldReason } from '@app/shared';
import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import { enqueueMail } from '../../mail-outbox/enqueue-mail.js';
import type { OrderRecord } from '../execution/execution-context.js';
import { auditOrderHeld } from '../execution/order-audit.js';
import { holdPendingOrder } from '../execution/order-writes.js';

/**
 * Why an order waits for its owner (our own words, for the log and the security log):
 * - `too_old`: the exchange answered (or still does not) when the alert is 24 hours old or more;
 * - `owner_decides`: the order is the owner's own decision (an approved proposal, a renewal), and the exchange was down;
 * - `exchange_failures`: this order's own step failed against the exchange, or it was sent, too many times;
 * - `unwatched`: nobody watched its exchange for a while (the worker was down), and the order is past its usual validity.
 */
export type HoldReason = 'too_old' | 'owner_decides' | 'exchange_failures' | 'unwatched';

/**
 * What a hold does after it was WRITTEN, for both ways into `held` (an exchange that did not answer, and a key it refused): it is logged, put on
 * the record - the system changed what will happen to someone's bot - and its owner is told by a mail put in the outbox (docs/engine.md,
 * ADR-8). Only the step that wrote the hold calls it, so an order is told once per time it is held.
 */
export const announceHold = async ({
  order,
  reason,
  at,
  ctx,
}: {
  order: OrderRecord;
  reason: HeldReason;
  at: Date;
  ctx: { readonly logger: Logger; readonly audit: AuditService };
}): Promise<void> => {
  ctx.logger.info({ orderId: order._id.toString(), reason }, 'An order waits for its owner');
  auditOrderHeld({ audit: ctx.audit, order, reason });
  await enqueueMail(
    { kind: 'order_held', userId: order.userId, orderId: order._id, reason, occurredAt: at },
    { logger: ctx.logger },
  );
};

/**
 * Hands an order that was not sent to its owner because an exchange did not answer: it becomes `held`, and the worker never sends it. Only a
 * `pending` order can be held this way - one that may exist on the exchange is asked about, never put aside. False: the order was moved or erased
 * meanwhile, and nothing was done. (An order the exchange refused for its key is held by `holdForKey`.)
 */
export const holdOrder = async (
  order: OrderRecord,
  reason: HoldReason,
  ctx: { readonly logger: Logger; readonly audit: AuditService; readonly now: () => Date },
): Promise<boolean> => {
  const at = ctx.now();
  const written = await holdPendingOrder(order, reason, at);
  if (written) await announceHold({ order, reason, at, ctx });
  return written;
};
