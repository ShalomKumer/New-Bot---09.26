import { OrderModel } from '../../order.model.js';
import { toHeldOrderView } from '../held.helpers.js';
import type { HeldOrderService } from '../held.types.js';

/** More than a person can have: a bot has at most one open action, and a person runs a bot of each strategy once. */
const LIST_LIMIT = 100;

/** The person's own orders that wait for them, the newest alert first. */
export const createListHeldOrders = (): HeldOrderService['list'] => async (userId) => {
  const orders = await OrderModel.find({ userId, status: 'held' })
    .sort({ signalReceivedAt: -1, _id: -1 })
    .limit(LIST_LIMIT)
    .lean();
  return orders.map(toHeldOrderView);
};
