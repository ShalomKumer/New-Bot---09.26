import { AppError } from '../../../platform/http/errors.js';

/**
 * One error for every kind of bad link - unknown, expired, already used, issued for another
 * address, or for an account that can no longer sign in. Telling them apart would let a caller
 * probe which tokens exist.
 */
export class InvalidResetTokenError extends AppError {
  constructor() {
    super('This reset link is invalid, expired, or already used', 400, 'INVALID_RESET_TOKEN');
  }
}
