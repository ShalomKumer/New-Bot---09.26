import type { RequestHandler } from 'express';
import { AppError, UnauthorizedError } from '../../platform/http/errors.js';

export class LegalConsentRequiredError extends AppError {
  constructor() {
    super(
      'Accept the terms of use and the privacy policy to continue',
      403,
      'LEGAL_CONSENT_REQUIRED',
    );
  }
}

/**
 * Must run after `requireAuth`. Closes every product route to an account that has not accepted the
 * terms of use and the privacy policy in their CURRENT versions - a new account made with Google, or
 * any account after a document changed. `/api/auth/*`, the account routes and `/api/legal/*` never
 * use this, so such a person can still read the documents, accept them, manage the account and sign out.
 */
export const requireLegalConsent: RequestHandler = (req, _res, next) => {
  if (req.user === undefined) {
    next(new UnauthorizedError());
    return;
  }
  if (req.user.legalPending.length > 0) {
    next(new LegalConsentRequiredError());
    return;
  }
  next();
};
