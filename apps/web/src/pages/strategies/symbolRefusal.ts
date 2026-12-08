import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';

/**
 * The line for the symbol field when the server says the exchange does not trade it, or `undefined` for any other failure: the
 * mistake is in that field, so both strategy forms say it there.
 */
export const symbolRefusalOf = (error: unknown): string | undefined =>
  error instanceof ApiError && error.code === 'SYMBOL_NOT_LISTED'
    ? describeError(error)
    : undefined;
