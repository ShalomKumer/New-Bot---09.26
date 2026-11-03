import { AppError } from '../../../platform/http/errors.js';

/**
 * One error for every kind of bad link - unknown, expired, already used, another account's, from
 * before the sessions ended or the address changed. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidEmailChangeTokenError extends AppError {
  constructor() {
    super('This link is invalid, expired, or already used', 400, 'INVALID_EMAIL_CHANGE_TOKEN');
  }
}

/** A second email-change request inside the cooldown. */
export class EmailChangeCooldownError extends AppError {
  constructor() {
    super(
      'A confirmation email was sent a moment ago; please wait before asking again',
      429,
      'EMAIL_CHANGE_COOLDOWN',
    );
  }
}

/** The mailer refused the confirmation email: nothing was kept, and the person can simply ask again. */
export class EmailChangeNotSentError extends AppError {
  constructor() {
    super('The confirmation email could not be sent. Try again', 503, 'EMAIL_NOT_SENT');
  }
}
