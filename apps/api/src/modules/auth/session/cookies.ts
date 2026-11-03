import type { CookieOptions, Request, Response } from 'express';
import type { Env } from '../../../platform/env.js';
import { ADD_PASSWORD_GRANT_TTL_SECONDS } from '../add-password/grant.js';
import { clearHandshakeCookie } from '../google/oauth-handshake.js';
import { CHALLENGE_TTL_SECONDS } from '../two-factor/challenge.js';
import { ACCESS_TOKEN_TTL_SECONDS } from './tokens.js';

export const ACCESS_COOKIE = 'at';
export const REFRESH_COOKIE = 'rt';
/** The two-factor challenge: proof that the password (or Google) was right, owed a code. */
export const CHALLENGE_COOKIE = 'tf';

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

/** The options of the access cookie: the shared base, every path, living as long as the access token. */
export const accessCookieOptions = (env: Env): CookieOptions => ({
  ...baseOptions(env),
  path: '/',
  maxAge: ACCESS_TOKEN_TTL_SECONDS * 1000,
});

/**
 * The browser drops the refresh cookie when its session ends, not after a fixed time: the same moment the
 * server stops accepting it (`session-lifetime.ts`), so a cookie that is still there is a cookie that can still
 * be tried.
 */
export const refreshCookieOptions = (
  env: Env,
  expiresAt: Date,
  now: Date = new Date(),
): CookieOptions => ({
  ...baseOptions(env),
  path: REFRESH_COOKIE_PATH,
  maxAge: Math.max(0, expiresAt.getTime() - now.getTime()),
});

/**
 * The refresh token the browser sent, if any. Only requests under `/api/auth` ever carry it. A
 * cookie whose value starts with `j:` is turned into an object by `cookie-parser`: that is not a
 * token, so it counts as none rather than reaching the hasher.
 */
export const refreshCookieOf = (req: Request): string | undefined => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' ? value : undefined;
};

export interface IssuedTokens {
  readonly accessToken: string;
  readonly refreshToken: string;
  /** When the refresh token stops being good - the refresh cookie lives exactly that long. */
  readonly refreshExpiresAt: Date;
}

/** Sets the access and refresh cookies of a new or renewed sign-in. */
export const setAuthCookies = (res: Response, env: Env, tokens: IssuedTokens): void => {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, accessCookieOptions(env));
  res.cookie(
    REFRESH_COOKIE,
    tokens.refreshToken,
    refreshCookieOptions(env, tokens.refreshExpiresAt),
  );
};

/** Clearing must use the same path/options as setting, or the browser keeps the cookie. */
export const clearAuthCookies = (res: Response, env: Env): void => {
  res.clearCookie(ACCESS_COOKIE, { ...baseOptions(env), path: '/' });
  res.clearCookie(REFRESH_COOKIE, { ...baseOptions(env), path: REFRESH_COOKIE_PATH });
};

/**
 * The challenge cookie is not a session: it opens one route (`/api/auth/2fa`) and does nothing
 * else, lives five minutes, and is only sent to `/api/auth` like the refresh cookie.
 */
export const challengeCookieOptions = (env: Env): CookieOptions => ({
  ...baseOptions(env),
  path: REFRESH_COOKIE_PATH,
  maxAge: CHALLENGE_TTL_SECONDS * 1000,
});

/** Sets the cookie that carries the single-use two-factor challenge. */
export const setChallengeCookie = (res: Response, env: Env, token: string): void => {
  res.cookie(CHALLENGE_COOKIE, token, challengeCookieOptions(env));
};

/** Clears the two-factor challenge cookie. */
export const clearChallengeCookie = (res: Response, env: Env): void => {
  res.clearCookie(CHALLENGE_COOKIE, { ...baseOptions(env), path: REFRESH_COOKIE_PATH });
};

/**
 * The add-password grant: proof that Google was just proven for this account. Like the challenge it
 * is not a session - it opens one route (`POST /api/account/password/add`), lives ten minutes, and is
 * only sent to that route's path.
 */
export const GRANT_COOKIE = 'pg';
export const GRANT_COOKIE_PATH = '/api/account/password';

/** The options of the add-password grant cookie: sent only to its route, living as long as the grant. */
export const grantCookieOptions = (env: Env): CookieOptions => ({
  ...baseOptions(env),
  path: GRANT_COOKIE_PATH,
  maxAge: ADD_PASSWORD_GRANT_TTL_SECONDS * 1000,
});

/** Sets the cookie that carries the add-password grant. */
export const setGrantCookie = (res: Response, env: Env, token: string): void => {
  res.cookie(GRANT_COOKIE, token, grantCookieOptions(env));
};

/** Clears the add-password grant cookie. */
export const clearGrantCookie = (res: Response, env: Env): void => {
  res.clearCookie(GRANT_COOKIE, { ...baseOptions(env), path: GRANT_COOKIE_PATH });
};

/**
 * Every cookie this API ever puts in a browser, gone: the session, a half-finished sign-in (the code
 * challenge), the add-password grant and the Google handshake - the last two name an account. For the end of
 * a session (sign-out, a deleted account, a reset, the undo link), so that nothing of the person is
 * left for whoever uses the device next (iron rule S9). A refresh that failed clears only the session's two
 * (`clearAuthCookies`): it is also what a visitor gets on every page load, and the code challenge of a
 * sign-in half done must survive a reload. A cookie added later joins this list, and a test
 * fails until it does (`cookies.test.ts`).
 */
export const clearAllCookies = (res: Response, env: Env): void => {
  clearAuthCookies(res, env);
  clearChallengeCookie(res, env);
  clearGrantCookie(res, env);
  clearHandshakeCookie(res, env);
};

/** The grant token the browser sent, if it sent a string (see `refreshCookieOf`). */
export const grantCookieOf = (req: Request): string | undefined => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[GRANT_COOKIE];
  return typeof value === 'string' ? value : undefined;
};

/** The challenge token the browser sent, if it sent a string (see `refreshCookieOf`). */
export const challengeCookieOf = (req: Request): string | undefined => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[CHALLENGE_COOKIE];
  return typeof value === 'string' ? value : undefined;
};
