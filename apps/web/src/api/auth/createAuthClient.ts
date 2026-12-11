import { botCheckHeaders } from '../botCheckHeader.js';
import { createHttpClient, type HttpClient } from '../http.js';
import type {
  User,
  AccountSummary,
  AddressClaimSent,
  TwoFactorRequired,
  Device,
  TwoFactorSetup,
  TwoFactorEnabled,
} from './types.js';
import type { AuthClient } from './contract.js';

/** What the auth client is built from: an HTTP layer shared with another client, or the origin of the API. */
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

/** Builds the auth client: each method is one call of the API, and gives back what the page needs. */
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

    register: (input, proof) =>
      request<{ user: User } | AddressClaimSent>('/api/auth/register', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
        headers: botCheckHeaders(proof),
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

    requestPasswordReset: (email, proof) =>
      request<{ ok: true }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: { email },
        refreshOnUnauthorized: false,
        headers: botCheckHeaders(proof),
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

    setPreferences: (hideAmounts) =>
      request<{ user: User }>('/api/account/preferences', {
        method: 'PATCH',
        body: { hideAmounts },
      }).then(userOf),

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
