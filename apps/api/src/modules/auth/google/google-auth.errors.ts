/** Why a Google sign-in (or the round trip to add a password) was refused; the route maps each to a page. */
export type GoogleSignInFailure =
  /** Google itself does not vouch for this email. */
  | 'email_unverified'
  /** An account with this email exists but cannot be linked automatically. */
  | 'link_required'
  | 'account_suspended'
  /** A round trip to add a password, made with a Google account that is not the one linked. */
  | 'wrong_account'
  /** A round trip to add a password, for an account that already has one. */
  | 'password_already_set'
  /** A brand-new account for an address that was just taken off another account (its owner may still undo that). */
  | 'address_held';

/** A Google sign-in that was refused, with the reason (never shown to the visitor as text). */
export class GoogleSignInError extends Error {
  readonly reason: GoogleSignInFailure;

  constructor(reason: GoogleSignInFailure) {
    super(`Google sign-in refused: ${reason}`);
    this.name = 'GoogleSignInError';
    this.reason = reason;
  }
}
