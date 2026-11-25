import { Types } from 'mongoose';
import { NotFoundError } from '../../../../platform/http/errors.js';
import { OrderModel } from '../../order.model.js';
import { heldOrderNotWaiting } from '../held.errors.js';

const NOT_FOUND_MESSAGE = 'Order not found';

/**
 * The person's own order, which must be waiting for them: someone else's reads exactly like one that does not exist, and one that no longer
 * waits is refused (`refused` records why).
 */
export const findOwnHeld = async (
  id: string,
  userId: string,
  refused: (reason: string) => void,
) => {
  if (!Types.ObjectId.isValid(id)) throw new NotFoundError(NOT_FOUND_MESSAGE);
  const order = await OrderModel.findOne({ _id: id, userId }).lean();
  if (order === null) throw new NotFoundError(NOT_FOUND_MESSAGE);
  if (order.status !== 'held') {
    refused('not_waiting');
    throw heldOrderNotWaiting();
  }
  return order;
};
