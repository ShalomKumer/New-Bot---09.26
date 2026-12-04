import type { Types } from 'mongoose';
import { BotModel, ConnectionModel, OrderModel, UserModel } from '../../../platform/db/models.js';
import { isAnswering, readHealth } from '../../exchange-health/exchange-health.js';
import { closingReason } from '../../orders/held/held-blocker.js';
import { HELD_PER_TICK } from '../engine.constants.js';
import { skipOrder } from '../execution/order-endings.js';
import type { DisposeContext } from './dispose-waiting.js';
import { supersedingSignal } from './superseding-signal.js';

/** The orders that wait: for their owner, or not sent while their market does not answer. */
const waitingFilter = async () => {
  const failing = [...(await readHealth()).values()]
    .filter((row) => !isAnswering(row))
    .map((row) => ({ exchange: row.exchange, network: row.network }));
  return {
    $or: [
      { status: 'held' as const },
      ...(failing.length === 0 ? [] : [{ status: 'pending' as const, $or: failing }]),
    ],
  };
};

/**
 * Closes the orders that wait and can no longer be traded, like the waiting proposals: the owner paused the bot or changed its mode, moved it to
 * another account or deleted it, the strategy was switched off, the exchange rejected the key, or the owner is leaving (`heldBlocker`) - for an
 * order that waits for its owner and for one that waits for its exchange - except an order held for a refused key, which stays while its bot is
 * paused for that key (`closingReason`). A held order a newer alert wrote nothing against (its bot could not
 * trade then) is closed by that alert too, so it is not offered for renewal. None of this sends anything. An order with no time limit can wait
 * for months, so the check goes round: the ones looked at longest ago first, so none is left out. An order whose bot AND owner are gone is
 * erased: it holds a deleted person's data.
 */
export const reconcileWaiting = async (ctx: DisposeContext): Promise<number> => {
  const waiting = await OrderModel.find(await waitingFilter())
    .sort({ heldCheckedAt: 1, _id: 1 })
    .limit(HELD_PER_TICK)
    .lean();
  if (waiting.length === 0) return 0;

  const bots = new Map(
    (
      await ConnectionModel.find({ _id: { $in: waiting.map((order) => order.connectionId) } })
        .select(
          'status pauseReason mode account.isUsable account.exchange account.network account.exchangeUid',
        )
        .lean()
    ).map((bot) => [bot._id.toString(), bot]),
  );
  const strategies = new Map(
    (
      await BotModel.find({ _id: { $in: waiting.map((order) => order.strategyId) } })
        .select('status')
        .lean()
    ).map((strategy) => [strategy._id.toString(), strategy.status]),
  );
  const owners = new Map(
    (
      await UserModel.find({ _id: { $in: waiting.map((order) => order.userId) } })
        .select('status')
        .lean()
    ).map((owner) => [owner._id.toString(), owner.status]),
  );

  const checked: Types.ObjectId[] = [];
  let closed = 0;
  for (const order of waiting) {
    const from = order.status === 'held' ? 'held' : 'pending';
    const owner = owners.get(order.userId.toString());
    const reason = closingReason({
      order,
      bot: bots.get(order.connectionId.toString()),
      strategyStatus: strategies.get(order.strategyId.toString()),
      ownerActive: owner === 'active',
    });
    if (reason === 'connection_gone' && owner === undefined) {
      await OrderModel.deleteOne({ _id: order._id, status: from });
      closed += 1;
      continue;
    }
    if (reason !== null) {
      if (await skipOrder(order, from, reason, ctx)) closed += 1;
      continue;
    }
    const newer = from === 'held' ? await supersedingSignal(order) : null;
    if (newer !== null) {
      const by = newer.action === order.side ? 'replaced' : 'cancelled_out';
      if (await skipOrder(order, from, by, ctx, newer._id)) closed += 1;
      continue;
    }
    checked.push(order._id);
  }
  if (checked.length > 0) {
    await OrderModel.updateMany({ _id: { $in: checked } }, { $set: { heldCheckedAt: ctx.now() } });
  }
  return closed;
};
