/**
 * Errors about an ACCOUNT as a whole, thrown from both sides of the identity code: the sign-in flows (`auth/`) and the
 * account's own changes (`account/`). They live here, beside the user model, so neither side has to import the other
 * for an error class.
 */
import { ConflictError } from '../../platform/http/errors.js';

/** The account changed while the request was being handled (a reset, another change). */
export class AccountChangedError extends ConflictError {
  constructor() {
    super('The account changed while this was being done. Try again', 'ACCOUNT_CHANGED');
  }
}

/** The address belongs to another account. Same code as registering with it. */
export class EmailTakenError extends ConflictError {
  constructor() {
    super('An account with this email already exists', 'EMAIL_TAKEN');
  }
}
