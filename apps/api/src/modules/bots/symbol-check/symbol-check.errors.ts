import { ConflictError } from '../../../platform/http/errors.js';

/** The exchange does not list the pair, does not trade it now, or cannot buy it by an amount of money: no bot could ever trade it. */
export const symbolNotListed = () =>
  new ConflictError('The exchange does not trade this pair', 'SYMBOL_NOT_LISTED');
