import { NOT_FOUND_PROOF_MS } from '../engine.constants.js';
import { lastSendOf, type ExecutionContext, type OrderRecord } from './execution-context.js';
import { endUnconfirmed } from './order-endings.js';
import { rescheduleOrder, returnToPending } from './order-writes.js';
import { handleReadFailure } from './read-failure.js';
import { settlePlaced } from './settle-placed.js';
import { lookForTradeOfOrder } from './trades-after-send.js';

/**
 * An order that was sent (or was about to be) and has no result yet: the exchange is ASKED, by our id, before anything else happens.
 *
 * - It has the order: that answer is the truth, and it is written (`settlePlaced`).
 * - It has no such order, yet: that is not proof until `NOT_FOUND_PROOF_MS` have passed since the last send (a request that timed out can
 *   still land until then), so the order waits.
 * - It has none, and the time has passed: the order is not found by our id - but "not found" is still not "does not exist" (the lookup may lag or
 *   lose an order that traded), so the account's TRADES are read too, from the time of the send (`lookForTradeOfOrder`, docs/engine.md, ADR-9):
 *   - a trade that may be the order: the order is never sent again, and ends `unconfirmed` (`possible_trade`) - its owner is told to look;
 *   - none, and the list is whole: the order does not exist and will not. Only now does it go back to `pending` - and the step ENDS there. The
 *     order is sent again on a LATER step, as the head of the bot's queue: that step takes the bot with the bot-must-be-active filter, so an
 *     owner who paused the bot (or an account the exchange rejected) in the meantime stops it, and the checks of a first send run (they may
 *     skip it as stale). The lock this step holds was taken for an order that was only being asked about, so it must never send;
 *   - the trades could not be read: nothing is known, nothing is sent, and the order is asked about again (`handleReadFailure`).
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
    await handleReadFailure(order, error, ctx);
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

  // The one way back to a second send is a proof that no order exists: a lookup that finds nothing is not enough, the trades are read.
  const verdict = await lookForTradeOfOrder(order, ctx);
  switch (verdict.kind) {
    case 'none':
      await returnToPending(order);
      return;
    case 'match':
      await endUnconfirmed(order, 'possible_trade', ctx);
      return;
    case 'unreadable':
      await handleReadFailure(order, verdict.error, ctx);
      return;
  }
};
