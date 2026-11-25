import { AppError, ConflictError } from '../../../platform/http/errors.js';

/** The order does not wait for its owner any more: they renewed it or gave it up (here or in another tab), or the system closed it. */
export const heldOrderNotWaiting = () =>
  new ConflictError('This order is not waiting any more', 'HELD_ORDER_NOT_WAITING');

/** The bot can no longer trade it: paused, its strategy off, another mode or account, a rejected key, or the owner leaving. */
export const heldOrderNotTradable = () =>
  new ConflictError('This bot cannot trade this order right now', 'HELD_ORDER_NOT_TRADABLE');

/** A newer alert of the strategy came since: the older action no longer applies (the user's rule: a newer alert cancels or replaces it). */
export const heldOrderSuperseded = () =>
  new ConflictError('A newer alert came since this order', 'HELD_ORDER_SUPERSEDED');

/** The decision could not be written in the security log first, so it was not made. */
export class OrderDecisionNotRecordedError extends AppError {
  constructor() {
    super(
      'The decision could not be recorded, so it was not made',
      503,
      'ORDER_DECISION_NOT_RECORDED',
    );
  }
}
