import type { UserRole, UserStatus } from '@app/shared';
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
  readonly createdAt: string;
}

/** The signed-in user's own account: the user, and how they can sign in. */
export interface AccountSummary {
  readonly user: User;
  readonly signIn: { readonly password: boolean; readonly google: boolean };
}

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface AuthClient {
  /** Full-page navigation target that starts the Google sign-in handshake. */
  readonly googleSignInUrl: string;
  register(input: RegisterInput): Promise<User>;
  login(input: LoginInput): Promise<User>;
  logout(): Promise<void>;
  me(): Promise<User>;
  verifyEmail(token: string): Promise<User>;
  resendVerification(): Promise<void>;
  /** Always resolves for a well-formed address: the API never says whether an account exists. */
  requestPasswordReset(email: string): Promise<void>;
  /** Sets the new password with the emailed token. Signs nobody in: every session has ended. */
  resetPassword(token: string, password: string): Promise<void>;
  account(): Promise<AccountSummary>;
  updateDisplayName(displayName: string): Promise<User>;
  /**
   * Needs the current password. Every other session of the account ends; this browser gets a fresh
   * one (the API sets its cookies), so the user stays signed in here.
   */
  changePassword(currentPassword: string, newPassword: string): Promise<void>;
  /** Ends every other session of the account. This browser stays signed in. */
  signOutOthers(): Promise<void>;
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

    register: (input) =>
      request<{ user: User }>('/api/auth/register', {
        method: 'POST',
        body: input,
        refreshOnUnauthorized: false,
      }).then(userOf),

    login: (input) =>
      request<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: input,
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

    requestPasswordReset: (email) =>
      request<{ ok: true }>('/api/auth/password-reset/request', {
        method: 'POST',
        body: { email },
        refreshOnUnauthorized: false,
      }).then(() => undefined),

    resetPassword: (token, password) =>
      request<{ ok: true }>('/api/auth/password-reset', {
        method: 'POST',
        body: { token, password },
        refreshOnUnauthorized: false,
      }).then(() => undefined),

    account: () => request<AccountSummary>('/api/account', { method: 'GET' }),

    updateDisplayName: (displayName) =>
      request<{ user: User }>('/api/account', { method: 'PATCH', body: { displayName } }).then(
        userOf,
      ),

    changePassword: (currentPassword, newPassword) =>
      request<{ ok: true }>('/api/account/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      }).then(() => undefined),

    signOutOthers: () =>
      request<{ ok: true }>('/api/account/sign-out-others', { method: 'POST', body: {} }).then(
        () => undefined,
      ),
  };
};
