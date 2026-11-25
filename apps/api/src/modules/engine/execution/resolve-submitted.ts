import { ExchangeAdapterError } from '../../../exchanges/adapter.js';
import { NOT_FOUND_PROOF_MS, RECHECK_AFTER_MS, UNCONFIRMED_AFTER_MS } from '../engine.constants.js';
import {
  hasFailedTooOften,
  noteExchangeFailure,
  waitAfterFailures,
} from '../outage/note-exchange-failure.js';
import { ORDER_MAX_EXCHANGE_FAILURES } from '../engine.constants.js';
import {
  lastSendOf,
  unconfirmedSince,
  type ExecutionContext,
  type OrderRecord,
} from './execution-context.js';
import { endUnconfirmed } from './order-endings.js';
import { rescheduleOrder, returnToPending } from './order-writes.js';
import { settlePlaced } from './settle-placed.js';

/**
 * The exchange could not be asked about an order that was sent. That says nothing about the order, so it is asked again soon - until
 * `UNCONFIRMED_AFTER_MS` have passed since the send (or since its exchange answered again after being down), when the order ends
 * `unconfirmed`: the record says we never learned, and never "no trade".
 */
export const couldNotAsk = async (
  order: OrderRecord,
  ctx: Pick<ExecutionContext, 'logger' | 'audit' | 'now'>,
  recheckAfterMs: number = RECHECK_AFTER_MS,
): Promise<void> => {
  const now = ctx.now();
  ctx.logger.warn(
    { orderId: order._id.toString(), reason: 'could_not_ask' },
    'The exchange could not be asked about an order',
  );
  if (now.getTime() - unconfirmedSince(order).getTime() >= UNCONFIRMED_AFTER_MS) {
    await endUnconfirmed(order, 'could_not_ask', ctx);
    return;
  }
  await rescheduleOrder(order, 'submitted', new Date(now.getTime() + recheckAfterMs));
};

/**
 * An order that was sent (or was about to be) and has no result yet: the exchange is ASKED, by our id, before anything else happens.
 *
 * - It has the order: that answer is the truth, and it is written (`settlePlaced`).
 * - It has no such order, yet: that is not proof until `NOT_FOUND_PROOF_MS` have passed since the last send (a request that timed out can
 *   still land until then), so the order waits.
 * - It has none, and the time has passed: the order does not exist and will not. Only now does it go back to `pending` - and the step ENDS
 *   there. The order is sent again on a LATER step, as the head of the bot's queue: that step takes the bot with the bot-must-be-active
 *   filter, so an owner who paused the bot (or an account the exchange rejected) in the meantime stops it, and the checks of a first send run
 *   (they may skip it as stale). The lock this step holds was taken for an order that was only being asked about, so it must never send.
 * - Its exchange does not answer: the market is told, and the order waits for it - the hour it may stay unconfirmed is not spent while
 *   nothing can answer. An order that failed this way as often as one may goes on to `couldNotAsk`, so it cannot hold its market for ever.
 * - It could not be asked for another reason: `couldNotAsk`.
 *
 * Neither the order's validity, nor a cap on tries, nor a pause of the bot moves a `submitted` order: only the exchange's answer does.
 */
export const resolveSubmitted = async (
  order: OrderRecord,
  ctx: ExecutionContext,
): Promise<void> => {
  let placed;
  try {
    placed = await ctx.adapter.getOrderByClientId(
      ctx.credentials,
      order.symbol,
      order.clientOrderId,
    );
  } catch (error) {
    if (error instanceof ExchangeAdapterError && error.reason === 'unreachable') {
      if (!hasFailedTooOften(order)) {
        await noteExchangeFailure({
          order,
          status: 'submitted',
          retryAfterMs: error.retryAfterMs,
          ctx,
        });
        return;
      }
      // It counts no more, but a wait the exchange ASKS for is the whole server's, and is always kept.
      const slow = waitAfterFailures(ORDER_MAX_EXCHANGE_FAILURES);
      if (error.retryAfterMs !== undefined) {
        await ctx.market.failed(error.retryAfterMs);
        await rescheduleOrder(order, 'submitted', new Date(ctx.now().getTime() + slow));
        return;
      }
      await couldNotAsk(order, ctx, slow);
      return;
    }
    await couldNotAsk(order, ctx);
    return;
  }
  if (placed !== null) {
    await settlePlaced(order, placed, ctx);
    return;
  }

  const provedAt = new Date(lastSendOf(order).getTime() + NOT_FOUND_PROOF_MS);
  if (ctx.now().getTime() < provedAt.getTime()) {
    await rescheduleOrder(order, 'submitted', provedAt);
    return;
  }
  await returnToPending(order);
};
