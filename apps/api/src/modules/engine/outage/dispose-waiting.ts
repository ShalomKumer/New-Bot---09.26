import { OUTAGE_RUN_BY_ITSELF_WITHIN_MS } from '@app/shared';
import { OrderModel } from '../../../platform/db/models.js';
import type { HealthRow } from '../../exchange-health/exchange-health.js';
import { ORDER_VALIDITY_MS } from '../engine.constants.js';
import type { OrderRecord } from '../execution/execution-context.js';
import { skipOrder } from '../execution/order-endings.js';
import type { AuditService } from '../../audit/audit.service.js';
import type { Logger } from '../../../platform/logger.js';
import { holdOrder } from './hold-order.js';
import { hasFailedTooOften, waitAfterFailures } from './note-exchange-failure.js';
import { isSet } from '../../../platform/is-set.js';

export interface DisposeContext {
  readonly logger: Logger;
  readonly audit: AuditService;
  readonly now: () => Date;
}

/** Whether the alert is old enough that the order may not run by itself after an exchange that was down. */
export const isTooOldToRunByItself = (
  order: Pick<OrderRecord, 'signalReceivedAt'>,
  now: Date,
): boolean => now.getTime() - order.signalReceivedAt.getTime() >= OUTAGE_RUN_BY_ITSELF_WITHIN_MS;

/** Whether the order is the owner's own decision: an approved proposal, or a renewal. */
export const isOwnersDecision = (order: Pick<OrderRecord, 'approvedAt' | 'resumedAt'>): boolean =>
  isSet(order.approvedAt) || isSet(order.resumedAt);

/** An order that was already too old to be sent when the series began: the outage did not make it late. */
const wasStaleBefore = (order: OrderRecord, series: Pick<HealthRow, 'startedAt'>): boolean =>
  isSet(series.startedAt) && order.notAfter < series.startedAt;

/**
 * An order that was NOT sent, when its market answers again (docs/engine.md, ADR-7), in this order:
 * 1. it failed against the exchange too often itself - it waits for its owner;
 * 2. it was stale before the series began - skipped, as any stale order;
 * 3. and 4. only when the series reached `down`: an alert 24 hours old or more, or an order that is its owner's own decision, waits for the
 *    owner - a series that never reached `down` (the exchange answered within about eight minutes) holds nothing;
 * 5. otherwise it is released: good again for the usual validity, counted from now.
 */
export const disposeWaiting = async (
  order: OrderRecord,
  series: HealthRow,
  ctx: DisposeContext,
): Promise<void> => {
  const now = ctx.now();
  if (hasFailedTooOften(order)) {
    await holdOrder(order, 'exchange_failures', ctx);
    return;
  }
  if (wasStaleBefore(order, series)) {
    await skipOrder(order, 'pending', 'stale', ctx);
    return;
  }
  if (isSet(series.downSince)) {
    if (isTooOldToRunByItself(order, now)) {
      await holdOrder(order, 'too_old', ctx);
      return;
    }
    if (isOwnersDecision(order)) {
      await holdOrder(order, 'owner_decides', ctx);
      return;
    }
  }
  const failures = order.exchangeFailures ?? 0;
  await OrderModel.updateOne(
    { _id: order._id, status: 'pending', attempts: order.attempts },
    {
      $set: {
        notAfter: new Date(now.getTime() + ORDER_VALIDITY_MS),
        releasedAt: series.recoveringSince,
        // An order that failed more than once goes after the others, which show first that trading works.
        ...(failures > 1
          ? { nextAttemptAt: new Date(now.getTime() + waitAfterFailures(failures)) }
          : {}),
      },
      ...(failures > 1 ? {} : { $unset: { nextAttemptAt: 1 } }),
    },
  );
};

/**
 * While a market is still `down`: an order whose alert is 24 hours old or more waits for its owner now - nothing of it will run by itself any
 * more, and its owner is not left waiting for an exchange that may take days.
 */
export const disposeAged = async (
  order: OrderRecord,
  series: HealthRow,
  ctx: DisposeContext,
): Promise<void> => {
  if (wasStaleBefore(order, series)) {
    await skipOrder(order, 'pending', 'stale', ctx);
    return;
  }
  await holdOrder(order, 'too_old', ctx);
};
