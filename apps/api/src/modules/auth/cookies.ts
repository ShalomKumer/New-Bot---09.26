import type { CookieOptions, Response } from 'express';
import type { Env } from '../../platform/env.js';
import { ACCESS_TOKEN_TTL_SECONDS, REFRESH_TOKEN_TTL_SECONDS } from './tokens.js';

export const ACCESS_COOKIE = 'at';
export const REFRESH_COOKIE = 'rt';

/** The refresh cookie is only ever sent to the auth endpoints, nowhere else. */
export const REFRESH_COOKIE_PATH = '/api/auth';

/**
 * Tokens live in httpOnly cookies, so script running in the page - including
 * injected script - can never read them. `sameSite: lax` blocks the cookie on
 * cross-site POSTs; combined with the CORS allowlist and the JSON-only rule on
 * mutating routes, that is the CSRF defence.
 */
const baseOptions = (env: Env): CookieOptions => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax',
});

export const accessCookieOptions = (env: Env): CookieOptions => ({
  ...baseOptions(env),
  path: '/',
  maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
});

export const refreshCookieOptions = (env: Env): CookieOptions => ({
  ...baseOptions(env),
  path: REFRESH_COOKIE_PATH,
  maxAge: REFRESH_TOKEN_TTL_SECONDS * 1000,
});

export interface IssuedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
}

export const setAuthCookies = (res: Response, env: Env, tokens: IssuedTokens): void => {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, accessCookieOptions(env));
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, refreshCookieOptions(env));
};

/** Clearing must use the same path/options as setting, or the browser keeps the cookie. */
export const clearAuthCookies = (res: Response, env: Env): void => {
  res.clearCookie(ACCESS_COOKIE, { ...baseOptions(env), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseOptions(env), path: REFRESH_COOKIE_PATH });
};
