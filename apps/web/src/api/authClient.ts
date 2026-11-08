/**
 * The entry of the auth client: its types are in `auth/types.ts`, the contract in `auth/contract.ts` and the
 * client itself in `auth/createAuthClient.ts`. This file only re-exports them, so the pages and the tests keep
 * their import path.
 */
export { ApiError, NetworkError } from './http.js';
export type { ValidationIssue } from './http.js';
export { isClaimSent, isTwoFactorRequired } from './auth/types.js';
export type {
  User,
  AccountSummary,
  RegisterInput,
  AddressClaimSent,
  RegisterResult,
  ClaimAddressInput,
  LoginInput,
  TwoFactorRequired,
  LoginResult,
  Device,
  TwoFactorSetup,
  TwoFactorEnabled,
} from './auth/types.js';
export type { AuthClient } from './auth/contract.js';
export { createAuthClient } from './auth/createAuthClient.js';
export type { AuthClientOptions } from './auth/createAuthClient.js';
