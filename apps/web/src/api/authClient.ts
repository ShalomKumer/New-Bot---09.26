import type { AccountLegalDocument, LegalAcceptance, UserRole, UserStatus } from '@app/shared';
import { createHttpClient, type HttpClient } from './http.js';

export { ApiError, NetworkError } from './http.js';
export type { ValidationIssue } from './http.js';

/** The user as the API serialises it: dates arrive as ISO strings. */
export interface User {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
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
  register(input: RegisterInput): Promise<RegisterResult>;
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
  requestPasswordReset(email: string): Promise<void>;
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

export type AuthClientOptions =
  | {
      /** Shares refresh-and-retry state with another client (e.g. botsClient) against the same API. */
      readonly http: HttpClient;
    }
  | {
      /** Origin of the API. Empty when it is served behind the same host (the dev proxy, too). */
      readonly baseUrl: string;
      readonly fetchImpl?: typeof fetch;
    };

export const createAuthClient = (options: AuthClientOptions): AuthClient => {
  const { request, baseUrl: apiBaseUrl } =
    'http' in options
      ? options.http
      : createHttpClient(
          options.fetchImpl !== undefined
            ? { baseUrl: options.baseUrl, fetchImpl: options.fetchImpl }
            : { baseUrl: options.baseUrl },
        );

  const userOf = (payload: { user: User }): User => payload.user;

  return {
    googleSignInUrl: `${apiBaseUrl}/api/auth/google`,
    googleAddPasswordUrl: `${apiBaseUrl}/api/auth/google/add-password`,

    register: (input) =>
      request<{ user: User } | AddressClaimSent>('/api/auth/register', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
      }).then((payload) => ('claimSent' in payload ? { claimSent: true } : payload.user)),

    claimAddress: (input) =>
      request<{ user: User }>('/api/auth/claim-address', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
      }).then(userOf),

    acceptLegal: (legal) =>
      request<{ user: User }>('/api/legal/accept', { method: 'POST', body: legal }).then(userOf),

    login: (input) =>
      request<{ user: User } | TwoFactorRequired>('/api/auth/login', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
      }).then((payload) =>
        'twoFactorRequired' in payload ? { twoFactorRequired: true } : payload.user,
      ),

    verifyTwoFactor: (code) =>
      request<{ user: User }>('/api/auth/2fa', {
        method: 'POST',
        body: { code },
        refreshOnUnauthorized: false,
      }).then(userOf),

    logout: () =>
      request<void>('/api/auth/logout', { method: 'POST', refreshOnUnauthorized: false }),

    me: () => request<{ user: User }>('/api/auth/me', { method: 'GET' }).then(userOf),

    verifyEmail: (token) =>
      request<{ user: User }>('/api/auth/verify-email', { method: 'POST', body: { token } }).then(
        userOf,
      ),

    resendVerification: () =>
      request<{ ok: true }>('/api/auth/verify-email/send', { method: 'POST', body: {} }).then(
        () => undefined,
      ),

    correctEmail: (email, currentPassword) =>
      request<{ user: User }>('/api/auth/verify-email/address', {
        method: 'POST',
        body: { email, currentPassword },
      }).then(userOf),

    requestPasswordReset: (email) =>
      request<{ ok: true }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: { email },
        refreshOnUnauthorized: false,
      }).then(() => undefined),

    resetPassword: (token, password, twoFactorCode) =>
      request<{ ok: true }>('/api/auth/password-reset', {
        method: 'POST',
        body: { token, password, ...(twoFactorCode !== undefined ? { twoFactorCode } : {}) },
        refreshOnUnauthorized: false,
      }).then(() => undefined),

    undoEmailChange: (token, password, twoFactorCode) =>
      request<{ ok: true }>('/api/auth/email-change-undo', {
        method: 'POST',
        body: { token, password, ...(twoFactorCode !== undefined ? { twoFactorCode } : {}) },
        refreshOnUnauthorized: false,
      }).then(() => undefined),

    account: () => request<AccountSummary>('/api/account', { method: 'GET' }),

    updateDisplayName: (displayName) =>
      request<{ user: User }>('/api/account', { method: 'PATCH', body: { displayName } }).then(
        userOf,
      ),

    changePassword: (currentPassword, newPassword, twoFactorCode) =>
      request<{ ok: true }>('/api/account/password', {
        method: 'POST',
        body: {
          currentPassword,
          newPassword,
          ...(twoFactorCode !== undefined ? { twoFactorCode } : {}),
        },
      }).then(() => undefined),

    requestEmailChange: (newEmail, currentPassword, twoFactorCode) =>
      request<{ pendingEmail: string }>('/api/account/email', {
        method: 'POST',
        body: {
          newEmail,
          currentPassword,
          ...(twoFactorCode !== undefined ? { twoFactorCode } : {}),
        },
      }).then((payload) => payload.pendingEmail),

    confirmEmailChange: (token) =>
      request<{ user: User }>('/api/account/email/confirm', {
        method: 'POST',
        body: { token },
      }).then(userOf),

    requestDataExport: (twoFactorCode) =>
      request<{ sentTo: string }>('/api/account/data-export', {
        method: 'POST',
        body: twoFactorCode !== undefined ? { twoFactorCode } : {},
      }).then((payload) => payload.sentTo),

    downloadDataExport: (token) =>
      request<unknown>('/api/account/data-export/download', {
        method: 'POST',
        body: { token },
      }).then((file) => JSON.stringify(file, null, 2)),

    requestAccountDeletion: (twoFactorCode) =>
      request<{ sentTo: string }>('/api/account/delete', {
        method: 'POST',
        body: twoFactorCode !== undefined ? { twoFactorCode } : {},
      }).then((payload) => payload.sentTo),

    confirmAccountDeletion: (token) =>
      request<{ ok: true }>('/api/account/delete/confirm', {
        method: 'POST',
        body: { token },
      }).then(() => undefined),

    addPassword: (newPassword) =>
      request<{ ok: true }>('/api/account/password/add', {
        method: 'POST',
        body: { newPassword },
      }).then(() => undefined),

    startTwoFactorSetup: (currentPassword) =>
      request<TwoFactorSetup>('/api/account/2fa/setup', {
        method: 'POST',
        body: { currentPassword },
      }),

    enableTwoFactor: (code) =>
      request<TwoFactorEnabled>('/api/account/2fa/enable', { method: 'POST', body: { code } }),

    regenerateBackupCodes: (currentPassword, code) =>
      request<{ backupCodes: readonly string[] }>('/api/account/2fa/backup-codes', {
        method: 'POST',
        body: { currentPassword, code },
      }).then((payload) => payload.backupCodes),

    disableTwoFactor: (currentPassword, code) =>
      request<{ user: User }>('/api/account/2fa/disable', {
        method: 'POST',
        body: { currentPassword, code },
      }).then(userOf),

    signOutOthers: () =>
      request<{ ok: true }>('/api/auth/sign-out-others', { method: 'POST', body: {} }).then(
        () => undefined,
      ),

    // Under /api/auth, like sign-out-others: the refresh cookie is only sent there, and both need it.
    listDevices: () =>
      request<{ devices: readonly Device[] }>('/api/auth/sessions', { method: 'GET' }).then(
        (payload) => payload.devices,
      ),

    endDevice: (id) =>
      request<{ ok: true }>('/api/auth/sessions/end', { method: 'POST', body: { id } }).then(
        () => undefined,
      ),
  };
};
