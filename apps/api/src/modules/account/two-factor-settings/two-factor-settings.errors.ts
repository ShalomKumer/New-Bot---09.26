import { ConflictError } from '../../../platform/http/errors.js';

/** Turning two-factor on for an account that already has it. */
export class TwoFactorAlreadyOnError extends ConflictError {
  constructor() {
    super('Two-factor authentication is already on', 'TWO_FACTOR_ALREADY_ON');
  }
}

/** Turning off (or renewing the backup codes of) an account that has no two-factor. */
export class TwoFactorNotOnError extends ConflictError {
  constructor() {
    super('Two-factor authentication is not on', 'TWO_FACTOR_NOT_ON');
  }
}

/** The secret that was shown was never confirmed in time (or was replaced): start the setup again. */
export class TwoFactorSetupExpiredError extends ConflictError {
  constructor() {
    super('This setup has expired. Start it again', 'TWO_FACTOR_SETUP_EXPIRED');
  }
}
