import { AppError } from '../../../platform/http/errors.js';

/**
 * One error for every kind of bad token - unknown, expired, already used, or
 * belonging to someone else. Telling them apart would let a caller probe
 * which tokens exist.
 */
export class InvalidVerificationTokenError extends AppError {
  constructor() {
    super(
      'This verification link is invalid, expired, or already used',
      400,
      'INVALID_VERIFICATION_TOKEN',
    );
  }
}

/** Verifying, or asking for a link, on an address that is already verified. */
export class EmailAlreadyVerifiedError extends AppError {
  constructor() {
    super('This email address is already verified', 409, 'EMAIL_ALREADY_VERIFIED');
  }
}

/** A second verification email asked for inside the cooldown. */
export class VerificationCooldownError extends AppError {
  constructor() {
    super(
      'A verification email was sent a moment ago; please wait before requesting another',
      429,
      'VERIFICATION_COOLDOWN',
    );
  }
}
