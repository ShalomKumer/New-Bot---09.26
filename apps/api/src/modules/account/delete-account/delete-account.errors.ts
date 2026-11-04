import { AppError, ConflictError } from '../../../platform/http/errors.js';

/**
 * One error for every kind of bad link - unknown, expired, already used, another account's, from
 * before the sessions ended or the address changed. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidDeleteAccountTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_DELETE_ACCOUNT_TOKEN');
  }
}

/** A second deletion mail asked for inside the cooldown. */
export class DeleteAccountCooldownError extends AppError {
  constructor() {
    super(
      'A link was sent a moment ago; please wait before asking again',
      429,
      'DELETE_ACCOUNT_COOLDOWN',
    );
  }
}

/** The mailer refused the email: nothing was kept, and the person can simply ask again. */
export class DeleteAccountNotSentError extends AppError {
  constructor() {
    super('The email could not be sent. Try again', 503, 'EMAIL_NOT_SENT');
  }
}

/** An admin is closed out of this on purpose: deleting the last one would leave nobody to run the site. */
export class AdminAccountNotDeletableError extends AppError {
  constructor() {
    super(
      'An admin account cannot be deleted. Ask the operator to remove the role first',
      403,
      'ADMIN_ACCOUNT_NOT_DELETABLE',
    );
  }
}

/**
 * The address was changed in the last 7 days, so the "this was not me" link in the old address's mail is
 * still live. Whoever holds a stolen session could delete the account and take that way back away from the
 * owner (the account would be gone before the link is used).
 */
export class EmailChangeUndoPendingError extends ConflictError {
  constructor() {
    super(
      'The email address was changed recently. Deleting the account opens when the time to undo that change has passed',
      'EMAIL_CHANGE_UNDO_PENDING',
    );
  }
}

/**
 * The account was claimed - it is closed to everyone, its sessions are over - but the erasure did not finish. The
 * operator finishes it (`admin:finish-deletions`); there is nothing the person can do, and trying again cannot work.
 */
export class DeletionInProgressError extends ConflictError {
  constructor() {
    super(
      'The account is closed and its deletion will be completed shortly. Nothing more is needed from you',
      'DELETION_IN_PROGRESS',
    );
  }
}
