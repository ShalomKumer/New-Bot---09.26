import { ExchangeAdapterError } from '../../../exchanges/adapter.js';
import {
  ORDER_MAX_EXCHANGE_FAILURES,
  RECHECK_AFTER_MS,
  UNCONFIRMED_AFTER_MS,
} from '../engine.constants.js';
import {
  hasFailedTooOften,
  noteExchangeFailure,
  waitAfterFailures,
} from '../outage/note-exchange-failure.js';
import { unconfirmedSince, type ExecutionContext, type OrderRecord } from './execution-context.js';
import { endUnconfirmed } from './order-endings.js';
import { rescheduleOrder } from './order-writes.js';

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
 * A read about an order that was sent failed - the order asked for by our id, or the account's trades after it. A read cannot have changed
 * anything, so the order stays `submitted` and nothing is sent:
 * - its exchange does not answer: the market is told, and the order waits for it - the hour it may stay unconfirmed is not spent while nothing
 *   can answer. An order that failed this way as often as one may goes on to `couldNotAsk`, so it cannot hold its market for ever;
 * - any other failure: `couldNotAsk`.
 */
export const handleReadFailure = async (
  order: OrderRecord,
  error: unknown,
  ctx: ExecutionContext,
): Promise<void> => {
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
};
