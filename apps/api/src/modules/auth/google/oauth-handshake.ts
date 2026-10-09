import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { CookieOptions, Response } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import type { Env } from '../../../platform/env.js';

/** Sent only to the Google routes, so no other endpoint ever sees it. */
export const HANDSHAKE_COOKIE = 'gs';
export const HANDSHAKE_COOKIE_PATH = '/api/auth/google';
/** Long enough to pick an account at Google, short enough that a leaked cookie is useless. */
export const HANDSHAKE_TTL_SECONDS = 10 * 60;

const JWT_ISSUER = 'automatic-trading';
/**
 * Deliberately NOT the access-token audience. A handshake cookie must never be
 * accepted as a session, and a session must never be accepted as a handshake,
 * even though both are signed with the same secret.
 */
const JWT_AUDIENCE = 'automatic-trading/oauth-handshake';
const JWT_ALGORITHM = 'HS256';

/**
 * The three secrets that tie a callback to the browser that started the flow:
 * - `state`: echoed back by Google; must match the cookie (login CSRF defence).
 * - `nonce`: embedded in the ID token; must match (token replay defence).
 * - `codeVerifier`: PKCE; proves to Google that we are the party that began.
 */
export interface OAuthHandshake {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
  /**
   * Present only on a round trip made on purpose to prove Google again for a signed-in account that
   * wants to add a password: the id of that account. It is sealed here, by a request that was
   * signed in, so the callback never has to take anybody's word for whose round trip this was.
   */
  readonly addPasswordFor?: string;
}

const randomToken = (): string => randomBytes(32).toString('base64url');

export const createHandshake = (): OAuthHandshake => ({
  state: randomToken(),
  nonce: randomToken(),
  codeVerifier: randomToken(),
});

/** PKCE S256: BASE64URL(SHA256(code_verifier)). */
export const codeChallengeOf = (codeVerifier: string): string =>
  createHash('sha256').update(codeVerifier, 'ascii').digest('base64url');

/** Constant-time comparison that also refuses to leak the expected length. */
export const stateMatches = (expected: string, presented: unknown): boolean => {
  if (typeof presented !== 'string') return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(presented, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
};

export interface HandshakeSealer {
  seal(handshake: OAuthHandshake): Promise<string>;
  /** Null for anything that is not a fresh, untampered handshake we sealed. */
  open(token: string | undefined): Promise<OAuthHandshake | null>;
}

const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

const isObjectId = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{24}$/.test(value);

/**
 * The handshake travels in a signed, expiring JWT inside an httpOnly cookie.
 * Signing means a tampered cookie fails closed; the expiry means an abandoned
 * flow cannot be completed hours later.
 */
export const createHandshakeSealer = (secret: string): HandshakeSealer => {
  const key = new TextEncoder().encode(secret);

  return {
    seal: (handshake) =>
      new SignJWT({
        st: handshake.state,
        no: handshake.nonce,
        cv: handshake.codeVerifier,
        ...(handshake.addPasswordFor !== undefined ? { ap: handshake.addPasswordFor } : {}),
      })
        .setProtectedHeader({ alg: JWT_ALGORITHM })
        .setIssuer(JWT_ISSUER)
        .setAudience(JWT_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${HANDSHAKE_TTL_SECONDS}s`)
        .sign(key),

    open: async (token) => {
      if (typeof token !== 'string' || token.length === 0) return null;
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          algorithms: [JWT_ALGORITHM],
        });
        const { st, no, cv, ap } = payload;
        if (!isToken(st) || !isToken(no) || !isToken(cv)) return null;
        // Present but malformed fails closed: it is never read as "an ordinary sign-in".
        if (ap === undefined) return { state: st, nonce: no, codeVerifier: cv };
        if (!isObjectId(ap)) return null;
        return { state: st, nonce: no, codeVerifier: cv, addPasswordFor: ap };
      } catch {
        return null;
      }
    },
  };
};

const cookieOptions = (env: Env): CookieOptions => ({
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  // Lax, not Strict: the callback is a top-level navigation arriving from
  // Google, and Strict would withhold the cookie on exactly that request.
  sameSite: 'lax',
  path: HANDSHAKE_COOKIE_PATH,
});

export const setHandshakeCookie = (res: Response, env: Env, sealed: string): void => {
  res.cookie(HANDSHAKE_COOKIE, sealed, {
    ...cookieOptions(env),
    maxAge: HANDSHAKE_TTL_SECONDS * 1000,
  });
};

/** Single use: cleared on every callback, success or failure. */
export const clearHandshakeCookie = (res: Response, env: Env): void => {
  res.clearCookie(HANDSHAKE_COOKIE, cookieOptions(env));
};
