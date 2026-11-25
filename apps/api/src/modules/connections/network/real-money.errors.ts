import { AppError } from '../../../platform/http/errors.js';

/**
 * The real exchange is for one account of the site, the one `REAL_MONEY_OWNER_ID` names (docs/engine.md, 2026-11-25). Everyone else - and
 * everyone, while none is named - is refused with this. It says nothing of who the owner is, or whether there is one.
 */
export class RealMoneyNotAllowedError extends AppError {
  constructor() {
    super('The real exchange is not open to this account', 403, 'REAL_MONEY_NOT_ALLOWED');
  }
}

/** The owner has not turned two-factor on: real money is not connected without it. */
export class RealMoneyTwoFactorRequiredError extends AppError {
  constructor() {
    super(
      'Turn on two-factor authentication to use the real exchange',
      403,
      'REAL_MONEY_TWO_FACTOR_REQUIRED',
    );
  }
}

/** The request is about the real exchange and does not carry what it needs: the password and the two-factor code. */
export class RealMoneyProofRequiredError extends AppError {
  constructor() {
    super(
      'The password and a two-factor code are required for the real exchange',
      400,
      'REAL_MONEY_PROOF_REQUIRED',
    );
  }
}
