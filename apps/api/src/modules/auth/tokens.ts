import { createHash, randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { userRoleSchema, type UserRole } from '@app/shared';
import { randomUrlSafeToken } from '../../platform/crypto/random-token.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

const JWT_ISSUER = 'automatic-trading';
const JWT_AUDIENCE = 'automatic-trading/api';
const JWT_ALGORITHM = 'HS256';

export interface AccessTokenClaims {
  readonly sub: string;
  readonly role: UserRole;
  /** The user's `sessionVersion` when the token was minted; a newer one in the database kills it. */
  readonly sv: number;
}

export interface AccessTokenSigner {
  sign(claims: AccessTokenClaims): Promise<string>;
  /** Returns null for anything that is not a valid, unexpired token we issued. */
  verify(token: string): Promise<AccessTokenClaims | null>;
}

/**
 * Short-lived access tokens.
 *
 * They are deliberately not revocable on their own - revocation happens by
 * killing the refresh session, after which no new access token can be minted.
 * That is why the TTL is only 15 minutes: it bounds how long a stolen token or
 * a stale role can be used. The one exception is `sv`: the user's `sessionVersion`
 * is compared on every request (`requireAuth`), so a password reset cuts off the
 * tokens already out there at once.
 */
export const createAccessTokenSigner = (secret: string): AccessTokenSigner => {
  const key = new TextEncoder().encode(secret);

  return {
    sign: (claims) =>
      new SignJWT({ role: claims.role, sv: claims.sv })
        .setProtectedHeader({ alg: JWT_ALGORITHM })
        // Unique per token, so two tokens minted in the same second still differ.
        .setJti(randomUUID())
        .setSubject(claims.sub)
        .setIssuer(JWT_ISSUER)
        .setAudience(JWT_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
        .sign(key),

    verify: async (token) => {
      try {
        const { payload } = await jwtVerify(token, key, {
          issuer: JWT_ISSUER,
          audience: JWT_AUDIENCE,
          algorithms: [JWT_ALGORITHM],
        });

        const role = userRoleSchema.safeParse(payload['role']);
        const sv = payload['sv'];
        if (
          typeof payload.sub !== 'string' ||
          payload.sub.length === 0 ||
          !role.success ||
          typeof sv !== 'number' ||
          !Number.isInteger(sv) ||
          sv < 0
        ) {
          return null;
        }
        return { sub: payload.sub, role: role.data, sv };
      } catch {
        return null;
      }
    },
  };
};

/**
 * Refresh tokens are opaque: 256 bits of randomness, nothing encoded inside.
 * Only their SHA-256 hash is stored, so a database leak does not hand out
 * usable sessions.
 */
export const generateRefreshToken = (): string => randomUrlSafeToken(32);

export const hashRefreshToken = (token: string): string =>
  createHash('sha256').update(token, 'utf8').digest('hex');
