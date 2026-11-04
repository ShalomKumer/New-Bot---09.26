import type { RequestMeta, SignInOutcome } from '../auth.types.js';
import type { GoogleProfile } from './google-client.js';

/** How a Google sign-in ended, and - for a brand-new account only - the grant that offers it a password. */
export interface GoogleSignInResult {
  readonly outcome: SignInOutcome;
  /**
   * Set for a brand-new account only: it signs in with Google alone, so the site offers it a
   * password right away, and Google was proven a moment ago. The token goes in the grant cookie.
   */
  readonly addPasswordGrant?: string;
}

/** Signing in with a verified Google identity, and proving it again to be allowed to add a password. */
export interface GoogleAuthService {
  /** Google is the first factor only: an account with two-factor on still owes its code. */
  signIn(profile: GoogleProfile, meta: RequestMeta): Promise<GoogleSignInResult>;
  /**
   * A signed-in account without a password has just proven Google again, on purpose, to be allowed
   * to add one. Returns the grant token - and starts NO session: the account is already signed in,
   * and this only says that this browser holds the Google account the account belongs to.
   */
  proveForPassword(profile: GoogleProfile, userId: string, meta: RequestMeta): Promise<string>;
}
