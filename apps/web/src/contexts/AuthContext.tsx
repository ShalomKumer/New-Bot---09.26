/**
 * The entry of the auth context (iron rule S9): the provider is in `auth/AuthProvider.tsx`, the hook in
 * `auth/useAuth.ts`, the type of the value in `auth/types.ts`. This file only re-exports them, so the pages and
 * the tests keep their import path.
 */
export { AuthProvider } from './auth/AuthProvider.js';
export { useAuth } from './auth/useAuth.js';
export type { AuthContextValue, AuthProviderProps } from './auth/types.js';
