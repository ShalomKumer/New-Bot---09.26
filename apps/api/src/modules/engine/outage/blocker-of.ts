import type { OrderSkipReason } from '@app/shared';
import { BotModel, ConnectionModel, UserModel } from '../../../platform/db/models.js';
import { heldBlocker, type HeldOrderFacts } from '../../orders/held/held-blocker.js';
import type { OrderRecord } from '../execution/execution-context.js';

/** Why one waiting order can no longer be traded (`heldBlocker`), read now: its bot, its strategy and its owner. */
export const blockerOf = async (
  order: OrderRecord & HeldOrderFacts,
): Promise<OrderSkipReason | null> => {
  const [bot, strategy, owner] = await Promise.all([
    ConnectionModel.findById(order.connectionId)
      .select('status mode account.isUsable account.exchange account.network account.exchangeUid')
      .lean(),
    BotModel.findById(order.strategyId).select('status').lean(),
    UserModel.exists({ _id: order.userId, status: 'active' }),
  ]);
  return heldBlocker({
    order,
    bot,
    strategyStatus: strategy?.status,
    ownerActive: owner !== null,
  });
};
