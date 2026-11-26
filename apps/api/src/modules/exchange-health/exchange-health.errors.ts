import { ConflictError } from '../../platform/http/errors.js';

/**
 * A person asked for an action of an order while its exchange has not answered for the whole series of tries: it could only wait, and be handed
 * back to them. So it is refused now, and nothing changes: they ask again once the exchange answers.
 */
export const exchangeNotAnswering = () =>
  new ConflictError('The exchange is not answering right now', 'EXCHANGE_NOT_ANSWERING');
