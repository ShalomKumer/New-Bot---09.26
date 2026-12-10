import type { AccountLegalDocument, LegalAcceptance, UserRole, UserStatus } from '@app/shared';

/** The user as the API serialises it: dates arrive as ISO strings. */
export interface User {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
  /** The person asked the site to hide the amounts of their money (the eye button of the bar): a display choice kept on the account. */
  readonly hideAmounts: boolean;
  /** The documents still to be accepted. While any is listed the product is closed (`/legal/accept`). */
  readonly legalPending: readonly AccountLegalDocument[];
  readonly createdAt: string;
}

/** The signed-in user's own account: the user, and how they can sign in. */
export interface AccountSummary {
  readonly user: User;
  readonly signIn: { readonly password: boolean; readonly google: boolean };
  /** Unused backup codes; `null` while two-factor is off. */
  readonly backupCodesLeft: number | null;
  /** The address a change is waiting on (its link is out and still works), or `null`. */
  readonly pendingEmail: string | null;
}

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
  /** The versions of the terms and the privacy policy that were on screen when the box was ticked. */
  readonly legal: LegalAcceptance;
}

/**
 * The address belongs to an account that never verified it, so nothing was created: a link went to the
 * address, and whoever opens it takes the address over (`claimAddress`). The person at the form is told so.
 */
export interface AddressClaimSent {
  readonly claimSent: true;
}

export type RegisterResult = User | AddressClaimSent;

/** Tells the two answers of registering apart: a link went to an address an unverified account holds, or the account was made. */
export const isClaimSent = (result: RegisterResult): result is AddressClaimSent =>
  'claimSent' in result;

/** What the page the emailed link opens sends: the name and the password are chosen there. */
export interface ClaimAddressInput {
  /** The link's token, from the address bar. */
  readonly token: string;
  readonly password: string;
  readonly displayName: string;
  /** The versions of the terms and the privacy policy on the screen when the box was ticked. */
  readonly legal: LegalAcceptance;
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

/**
 * The password was right but the account has two-factor on: there is no session yet, only a
 * challenge (a cookie the API set) that a six-digit code turns into one.
 */
export interface TwoFactorRequired {
  readonly twoFactorRequired: true;
}

export type LoginResult = User | TwoFactorRequired;

/** Tells the two answers of a sign-in apart: a challenge that a code finishes, or the signed-in user. */
export const isTwoFactorRequired = (result: LoginResult): result is TwoFactorRequired =>
  'twoFactorRequired' in result;

/**
 * One browser or phone the account is signed in on. `browser` and `os` are short names the API read from
 * what the browser said about itself (`null` where it was not recognised) - never the raw text.
 */
export interface Device {
  /** Stable while the device's sign-in renews. Not a credential. */
  readonly id: string;
  /** The device this very request comes from. */
  readonly current: boolean;
  readonly browser: string | null;
  readonly os: string | null;
  readonly ip: string | null;
  /** When the device last renewed its sign-in (ISO). */
  readonly lastActiveAt: string;
}

/** What an authenticator app needs to add the account. Shown once; the API never sends it again. */
export interface TwoFactorSetup {
  readonly secret: string;
  readonly otpauthUrl: string;
}

/** Turning two-factor on: the user, and the ten backup codes - shown once, never sent again. */
export interface TwoFactorEnabled {
  readonly user: User;
  readonly backupCodes: readonly string[];
}
