import type { LegalAcceptance } from '@app/shared';
import type {
  User,
  AccountSummary,
  RegisterInput,
  RegisterResult,
  ClaimAddressInput,
  LoginInput,
  LoginResult,
  Device,
  TwoFactorSetup,
  TwoFactorEnabled,
} from './types.js';

/** Everything the app asks of the API about signing in and about the signed-in account. */
export interface AuthClient {
  /** Full-page navigation target that starts the Google sign-in handshake. */
  readonly googleSignInUrl: string;
  /**
   * Full-page navigation target for a signed-in account that signs in with Google only and wants a
   * password: it proves Google again, then comes back to the add-password page.
   */
  readonly googleAddPasswordUrl: string;
  /**
   * Makes the account and signs it in. For an address that an unverified account holds it makes nothing:
   * it resolves with `{ claimSent: true }` and a link goes to the address.
   */
  register(input: RegisterInput, proof?: string): Promise<RegisterResult>;
  /**
   * Redeems the link mailed to an address that an unverified account held: that account is erased and a
   * verified one is made with the name and password given here, and signed in. Resolves with the user.
   */
  claimAddress(input: ClaimAddressInput): Promise<User>;
  /**
   * Records that the signed-in account accepted the terms and the privacy policy, in the versions it
   * was shown. Resolves with the user, whose `legalPending` is empty from then on.
   */
  acceptLegal(legal: LegalAcceptance): Promise<User>;
  login(input: LoginInput): Promise<LoginResult>;
  /** The second step of a sign-in: the code from the authenticator app finishes it. */
  verifyTwoFactor(code: string): Promise<User>;
  logout(): Promise<void>;
  me(): Promise<User>;
  verifyEmail(token: string): Promise<User>;
  resendVerification(): Promise<void>;
  /**
   * For an account that has not verified its address: moves it to the right one (the current password
   * is asked) and mails a fresh link there. Resolves with the user, now at the new address and still
   * unverified. The session stays.
   */
  correctEmail(email: string, currentPassword: string): Promise<User>;
  /** Always resolves for a well-formed address: the API never says whether an account exists. */
  requestPasswordReset(email: string, proof?: string): Promise<void>;
  /**
   * Sets the new password with the emailed token. Signs nobody in: every session has ended. An
   * account with two-factor on also needs its code (`TWO_FACTOR_CODE_REQUIRED` when it is missing).
   */
  resetPassword(token: string, password: string, twoFactorCode?: string): Promise<void>;
  /**
   * Redeems the "this was not me" link from the old address's mail, signed in or not: the old
   * address comes back, the password is the one chosen here, and every session of the account ends.
   * Signs nobody in. Two-factor, when on, asks for its code like a reset does.
   */
  undoEmailChange(token: string, password: string, twoFactorCode?: string): Promise<void>;
  account(): Promise<AccountSummary>;
  updateDisplayName(displayName: string): Promise<User>;
  /** Saves how the site shows the person's own money (hidden behind dots or not) and answers with the person. */
  setPreferences(hideAmounts: boolean): Promise<User>;
  /**
   * Needs the current password. Every other session of the account ends; this browser gets a fresh
   * one (the API sets its cookies), so the user stays signed in here. An account with two-factor
   * on also needs its code.
   */
  changePassword(
    currentPassword: string,
    newPassword: string,
    twoFactorCode?: string,
  ): Promise<void>;
  /**
   * Asks for another address: emails a single-use link to the NEW one, and changes nothing until it
   * is opened. Needs the current password (and the code when two-factor is on). Resolves with the
   * address the link went to.
   */
  requestEmailChange(
    newEmail: string,
    currentPassword: string,
    twoFactorCode?: string,
  ): Promise<string>;
  /**
   * Redeems the link for the signed-in account it was sent for: the address changes (and is
   * verified), every other session ends, and this browser gets a fresh one. Resolves with the user.
   */
  confirmEmailChange(token: string): Promise<User>;
  /**
   * Asks for a copy of the data the site holds about the account: emails a single-use link to the
   * account's own address (the code is needed when two-factor is on). Resolves with that address.
   */
  requestDataExport(twoFactorCode?: string): Promise<string>;
  /**
   * Redeems the link for the signed-in account it was sent for. Resolves with the file's text - the
   * copy is built at that moment, kept nowhere, and the link works once.
   */
  downloadDataExport(token: string): Promise<string>;
  /**
   * Asks to delete the signed-in account: nothing is deleted yet, a single-use link goes to the
   * account's own address (the code is needed when two-factor is on). Resolves with that address.
   */
  requestAccountDeletion(twoFactorCode?: string): Promise<string>;
  /**
   * Redeems the link for the signed-in account it was sent for, and deletes the account - for good.
   * Every session ends; the browser's cookies are cleared by the answer.
   */
  confirmAccountDeletion(token: string): Promise<void>;
  /**
   * The first password of an account that signs in with Google only. It works only right after a
   * Google round trip made for this account (`REAUTH_REQUIRED` otherwise). Every other session ends;
   * this browser gets a fresh one, so the user stays signed in here.
   */
  addPassword(newPassword: string): Promise<void>;
  /** Step one of turning two-factor on (admins): the password, and a secret comes back. Nothing is on yet. */
  startTwoFactorSetup(currentPassword: string): Promise<TwoFactorSetup>;
  /**
   * Step two: the first code from the app turns it on. Every other session ends. The answer carries
   * the first set of backup codes - the only time they are shown.
   */
  enableTwoFactor(code: string): Promise<TwoFactorEnabled>;
  /** A new set of ten backup codes (the old set stops working). Needs the password AND a code. */
  regenerateBackupCodes(currentPassword: string, code: string): Promise<readonly string[]>;
  /** Needs the password AND a code. Every other session ends. */
  disableTwoFactor(currentPassword: string, code: string): Promise<User>;
  /** Ends every other session of the account. This browser stays signed in. */
  signOutOthers(): Promise<void>;
  /** The devices signed in to this account: this one first, then the newest. */
  listDevices(): Promise<readonly Device[]>;
  /** Ends one other device. Ending one that is already over is not an error; this device's own is (`CURRENT_DEVICE`). */
  endDevice(id: string): Promise<void>;
}
