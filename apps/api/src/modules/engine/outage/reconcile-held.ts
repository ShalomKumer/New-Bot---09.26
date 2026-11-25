import type { Types } from 'mongoose';
import { BotModel, ConnectionModel, OrderModel, UserModel } from '../../../platform/db/models.js';
import { heldBlocker } from '../../orders/held/held-blocker.js';
import { HELD_PER_TICK } from '../engine.constants.js';
import { skipOrder } from '../execution/order-endings.js';
import type { DisposeContext } from './dispose-waiting.js';

/**
 * Closes the orders that wait for their owner and can no longer be renewed: the owner paused the bot or changed its mode, moved it to another
 * account or deleted it, the strategy was switched off, the exchange rejected the key, or the owner is leaving (`heldBlocker`). None of this
 * sends anything. An order with no time limit can wait for months, so the check goes round: the ones looked at longest ago first, so none is
 * left out. An order whose bot AND owner are gone is erased: it holds a deleted person's data.
 */
export const reconcileHeld = async (ctx: DisposeContext): Promise<number> => {
  const held = await OrderModel.find({ status: 'held' })
    .sort({ heldCheckedAt: 1, _id: 1 })
    .limit(HELD_PER_TICK)
    .lean();
  if (held.length === 0) return 0;

  const bots = new Map(
    (
      await ConnectionModel.find({ _id: { $in: held.map((order) => order.connectionId) } })
        .select('status mode account.isUsable account.exchange account.network account.exchangeUid')
        .lean()
    ).map((bot) => [bot._id.toString(), bot]),
  );
  const strategies = new Map(
    (
      await BotModel.find({ _id: { $in: held.map((order) => order.strategyId) } })
        .select('status')
        .lean()
    ).map((strategy) => [strategy._id.toString(), strategy.status]),
  );
  const owners = new Map(
    (
      await UserModel.find({ _id: { $in: held.map((order) => order.userId) } })
        .select('status')
        .lean()
    ).map((owner) => [owner._id.toString(), owner.status]),
  );

  const checked: Types.ObjectId[] = [];
  let closed = 0;
  for (const order of held) {
    const owner = owners.get(order.userId.toString());
    const reason = heldBlocker({
      order,
      bot: bots.get(order.connectionId.toString()),
      strategyStatus: strategies.get(order.strategyId.toString()),
      ownerActive: owner === 'active',
    });
    if (reason === null) {
      checked.push(order._id);
    } else if (reason === 'connection_gone' && owner === undefined) {
      await OrderModel.deleteOne({ _id: order._id, status: 'held' });
      closed += 1;
    } else if (await skipOrder(order, 'held', reason, ctx)) {
      closed += 1;
    }
  }
  if (checked.length > 0) {
    await OrderModel.updateMany(
      { _id: { $in: checked }, status: 'held' },
      { $set: { heldCheckedAt: ctx.now() } },
    );
  }
  return closed;
};
