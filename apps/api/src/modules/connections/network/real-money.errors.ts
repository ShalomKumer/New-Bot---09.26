import { AppError } from '../../../platform/http/errors.js';

/**
 * The real exchange is closed on this site: `REAL_MONEY_OPEN` is off - the kill switch (docs/engine.md, 2026-12-09; before that the real exchange
 * was one account's, named by `REAL_MONEY_OWNER_ID`). Everyone is refused with this, whoever they are; it says nothing of the server's setup.
 */
export class RealMoneyNotAllowedError extends AppError {
  constructor() {
    super('The real exchange is not open on this site', 403, 'REAL_MONEY_NOT_ALLOWED');
  }
}

/** The person has not turned two-factor on: real money is not connected, and not turned on again, without it. */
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
