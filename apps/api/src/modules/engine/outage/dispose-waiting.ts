import { OUTAGE_RUN_BY_ITSELF_WITHIN_MS } from '@app/shared';
import { OrderModel } from '../../../platform/db/models.js';
import { isSet } from '../../../platform/is-set.js';
import type { Logger } from '../../../platform/logger.js';
import type { AuditService } from '../../audit/audit.service.js';
import { ORDER_VALIDITY_MS, TROUBLE_REPORT_GRACE_MS } from '../engine.constants.js';
import type { OrderRecord } from '../execution/execution-context.js';
import { skipOrder } from '../execution/order-endings.js';
import { blockerOf } from './blocker-of.js';
import { holdOrder } from './hold-order.js';
import { earliestOpenSignal } from './newer-signals.js';
import { hasFailedTooOften, waitAfterFailures } from './note-exchange-failure.js';
import { supersedingSignal } from './superseding-signal.js';

export interface DisposeContext {
  readonly logger: Logger;
  readonly audit: AuditService;
  readonly now: () => Date;
}

/** The series an order waited through. */
export interface Series {
  readonly startedAt?: Date | null | undefined;
  readonly downSince?: Date | null | undefined;
  readonly unwatched?: boolean | null | undefined;
  readonly recoveringSince?: Date | null | undefined;
}

/** Whether an order was dealt with, or must be looked at again once the signals of its strategy are all fanned out. */
export type Disposal = 'done' | 'deferred';

/** Whether the alert is old enough that the order may not run by itself after an exchange that did not answer. */
export const isTooOldToRunByItself = (
  order: Pick<OrderRecord, 'signalReceivedAt'>,
  now: Date,
): boolean => now.getTime() - order.signalReceivedAt.getTime() >= OUTAGE_RUN_BY_ITSELF_WITHIN_MS;

/** Whether the order is the owner's own decision: an approved proposal, or a renewal. */
export const isOwnersDecision = (order: Pick<OrderRecord, 'approvedAt' | 'resumedAt'>): boolean =>
  isSet(order.approvedAt) || isSet(order.resumedAt);

/**
 * An order that was already too old to be sent when the trouble began: the outage did not make it late. The trouble begins with its series (or,
 * for an order that was sent, the one it waited through) - never with an old send of its own. A failure reported just after the order ran out
 * still counts: the send that met it was made in time (`TROUBLE_REPORT_GRACE_MS`).
 */
const wasStaleBefore = (order: OrderRecord, series: Series): boolean => {
  const began = [series.startedAt, order.outageStartedAt].filter(isSet).map((at) => at.getTime());
  return (
    began.length > 0 && order.notAfter.getTime() + TROUBLE_REPORT_GRACE_MS < Math.min(...began)
  );
};

/**
 * An order that was NOT sent, when its market answers again (docs/engine.md, ADR-7), in this order:
 * 1. it was stale before the trouble began - skipped, as any stale order;
 * 2. its bot cannot trade it any more (paused, moved, another mode, a rejected key...) - skipped with that reason, BEFORE any alert is asked:
 *    an order of an account the bot left must not close one of its new account;
 * 3. a signal of its strategy is still being fanned out - looked at again after it;
 * 4. the next alert wrote nothing that can settle it with it (its bot was paused then, say) - closed by that alert: cancelled by the other
 *    side, replaced by the same one (`supersedingSignal`);
 * 5. it failed against the exchange, or was sent, too often - it waits for its owner;
 * 6. nobody watched the exchange for a while, and it is past its usual validity - it waits for its owner;
 * 7. not the owner's own decision, and the alert is 24 hours old or more - it waits for its owner;
 * 8. the series reached `down` and it is the owner's own decision - it waits for its owner. A series that never reached `down` (the exchange
 *    answered within about eight minutes) holds no decision of the owner's;
 * 9. otherwise it is released: good again for the usual validity, counted from now.
 * An order that was sent and proved not to exist carries what it waited through (`outage...`), which counts as the series' own.
 */
export const disposeWaiting = async (
  order: OrderRecord,
  series: Series,
  ctx: DisposeContext,
): Promise<Disposal> => {
  const now = ctx.now();
  if (wasStaleBefore(order, series)) {
    await skipOrder(order, 'pending', 'stale', ctx);
    return 'done';
  }
  const blocker = await blockerOf(order);
  if (blocker !== null) {
    await skipOrder(order, 'pending', blocker, ctx);
    return 'done';
  }
  if ((await earliestOpenSignal(order.strategyId, order.signalId)) !== null) return 'deferred';
  const newer = await supersedingSignal(order);
  if (newer !== null) {
    const reason = newer.action === order.side ? 'replaced' : 'cancelled_out';
    await skipOrder(order, 'pending', reason, ctx, newer._id);
    return 'done';
  }
  const unwatched = series.unwatched === true || order.outageUnwatched === true;
  const wentDown = isSet(series.downSince) || order.outageWentDown === true;
  const owners = isOwnersDecision(order);
  const holdFor = hasFailedTooOften(order)
    ? 'exchange_failures'
    : unwatched && order.notAfter < now
      ? 'unwatched'
      : !owners && isTooOldToRunByItself(order, now)
        ? 'too_old'
        : wentDown && owners
          ? 'owner_decides'
          : null;
  if (holdFor !== null) {
    await holdOrder(order, holdFor, ctx);
    return 'done';
  }
  const failures = order.exchangeFailures ?? 0;
  await OrderModel.updateOne(
    { _id: order._id, status: 'pending', attempts: order.attempts },
    {
      $set: {
        notAfter: new Date(now.getTime() + ORDER_VALIDITY_MS),
        releasedAt: series.recoveringSince ?? now,
        // An order that failed more than once goes after the others, which show first that trading works.
        ...(failures > 1
          ? { nextAttemptAt: new Date(now.getTime() + waitAfterFailures(failures)) }
          : {}),
      },
      $unset: {
        outageStartedAt: 1,
        outageWentDown: 1,
        outageUnwatched: 1,
        ...(failures > 1 ? {} : { nextAttemptAt: 1 }),
      },
    },
  );
  return 'done';
};

/**
 * While a market is still `down`: an order whose alert is 24 hours old or more waits for its owner now - nothing of it will run by itself any
 * more, and its owner is not left waiting for an exchange that may take days.
 */
export const disposeAged = async (
  order: OrderRecord,
  series: Series,
  ctx: DisposeContext,
): Promise<void> => {
  if (wasStaleBefore(order, series)) {
    await skipOrder(order, 'pending', 'stale', ctx);
    return;
  }
  await holdOrder(order, 'too_old', ctx);
};
