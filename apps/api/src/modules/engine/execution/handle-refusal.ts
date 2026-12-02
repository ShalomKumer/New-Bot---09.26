import type { ExchangeOrderError } from '../../../exchanges/exchange-order.types.js';
import { noteExchangeFailure } from '../outage/note-exchange-failure.js';
import type { ExecutionContext, OrderRecord } from './execution-context.js';
import { failOrder } from './order-endings.js';
import { returnToPending } from './order-writes.js';
import { pauseForRejectedKey } from './pause-for-rejected-key.js';

/**
 * The exchange rejected the bot's key, or it may not trade: the bot is stopped the way the account monitor stops one (`pauseForRejectedKey`:
 * paused for `key_rejected`, its account unusable, audited, its owner told) and the order ends `rejected`.
 */
export const rejectKey = async ({
  order,
  from,
  reason,
  ctx,
}: {
  order: OrderRecord;
  from: 'pending' | 'submitted';
  reason: 'invalid_credentials' | 'permission_denied';
  ctx: ExecutionContext;
}): Promise<void> => {
  // Guarded by the account the order was made for: a bot that moved on since is not stopped for the old account's key.
  await pauseForRejectedKey({
    target: {
      connectionId: order.connectionId,
      network: order.network,
      exchangeUid: order.accountExchangeUid,
      ...(ctx.keyIv !== undefined ? { keyIv: ctx.keyIv } : {}),
    },
    reason,
    source: 'order',
    orderId: order._id,
    audit: ctx.audit,
    logger: ctx.logger,
    now: ctx.now,
    notify: ctx.notifyKeyRejected,
  });
  await failOrder(order, from, { status: 'rejected', failureKind: reason }, ctx);
};

/**
 * The exchange REFUSED the order and said so in a way that proves no order exists (`outcomeUnknown` is false). Only then is it safe to
 * decide what comes next without asking the exchange first:
 * - the exchange is not taking requests (`transient`: busy, too many, our clock): the order goes back to `pending` and its market is told - it
 *   waits for the exchange like every order of that market, and is never failed for it (docs/engine.md, ADR-7);
 * - a key the exchange rejects, or one that may not trade, stops the bot and ends the order `rejected` (`rejectKey`);
 * - anything else ends the order `rejected` with the kind - no dollars, a symbol that does not trade - and the bot stays on; the exchange
 *   took the request and judged it, so trading works.
 */
export const handleRefusal = async (
  order: OrderRecord,
  error: ExchangeOrderError,
  ctx: ExecutionContext,
): Promise<void> => {
  if (error.kind === 'transient') {
    if (!(await returnToPending(order))) return;
    await noteExchangeFailure({
      order: { ...order, status: 'pending' },
      status: 'pending',
      retryAfterMs: error.retryAfterMs,
      ctx,
    });
    return;
  }

  if (error.kind === 'invalid_credentials' || error.kind === 'permission_denied') {
    await rejectKey({ order, from: 'submitted', reason: error.kind, ctx });
    return;
  }
  await failOrder(order, 'submitted', { status: 'rejected', failureKind: error.kind }, ctx);
  await ctx.market.traded();
};
