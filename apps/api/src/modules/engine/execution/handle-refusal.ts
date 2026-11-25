import type { ExchangeOrderError } from '../../../exchanges/exchange-order.types.js';
import { ConnectionModel } from '../../../platform/db/models.js';
import { ORDER_MAX_ATTEMPTS, TRANSIENT_RETRY_DELAYS_MS } from '../engine.constants.js';
import type { ExecutionContext, OrderRecord } from './execution-context.js';
import { auditKeyRejected } from './order-audit.js';
import { failOrder } from './order-endings.js';
import { returnToPending } from './order-writes.js';

/**
 * The exchange REFUSED the order and said so in a way that proves no order exists (`outcomeUnknown` is false). Only then is it safe to
 * decide what comes next without asking the exchange first:
 * - a busy exchange (`transient`) is tried again after a wait that grows, up to `ORDER_MAX_ATTEMPTS` sends, then the order fails;
 * - a key the exchange rejects, or one that may not trade, marks the bot's account unusable (the owner is told by the monitor, a later
 *   branch) and ends the order `rejected`;
 * - anything else ends the order `rejected` with the kind - no dollars, a symbol that does not trade - and the bot stays on.
 *
 * `attemptsNow` is the number of sends including the one that was refused.
 */
export const handleRefusal = async (
  order: OrderRecord,
  attemptsNow: number,
  error: ExchangeOrderError,
  ctx: ExecutionContext,
): Promise<void> => {
  const now = ctx.now();

  if (error.kind === 'transient') {
    if (attemptsNow < ORDER_MAX_ATTEMPTS) {
      const wait =
        TRANSIENT_RETRY_DELAYS_MS[attemptsNow - 1] ?? TRANSIENT_RETRY_DELAYS_MS.at(-1) ?? 0;
      await returnToPending(order, new Date(now.getTime() + wait));
      return;
    }
    await failOrder(
      order,
      'submitted',
      { status: 'failed', failureKind: 'transient', error: 'attempts_exhausted' },
      ctx,
    );
    return;
  }

  if (error.kind === 'invalid_credentials' || error.kind === 'permission_denied') {
    // Guarded by the account the order was made for: a bot that moved on since is not marked for the old account's key.
    await ConnectionModel.updateOne(
      {
        _id: order.connectionId,
        'account.network': order.network,
        'account.exchangeUid': order.accountExchangeUid,
      },
      { $set: { 'account.isUsable': false, 'account.lastErrorAt': now } },
    );
    auditKeyRejected({ audit: ctx.audit, order, reason: error.kind });
  }
  await failOrder(order, 'submitted', { status: 'rejected', failureKind: error.kind }, ctx);
};
