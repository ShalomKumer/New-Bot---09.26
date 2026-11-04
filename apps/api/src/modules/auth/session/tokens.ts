import { randomUUID } from 'node:crypto';
import { jwtVerify, SignJWT } from 'jose';
import { userRoleSchema, type UserRole } from '@app/shared';
import { randomUrlSafeToken, sha256Hex } from '../../../platform/crypto/random-token.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

const JWT_ISSUER = 'automatic-trading';
const JWT_AUDIENCE = 'automatic-trading/api';
const JWT_ALGORITHM = 'HS256';

export interface AccessTokenClaims {
  readonly sub: string;
  readonly role: UserRole;
  /** The user's `sessionVersion` when the token was minted; a newer one in the database kills it. */
  readonly sv: number;
  /**
   * The `familyId` of the sign-in (one browser's refresh tokens) the token was minted for. `requireAuth` asks
   * that the sign-in is still live, so a sign-out, an ended device or a killed family cuts the token off at once.
   */
  readonly fid: string;
}

export interface AccessTokenSigner {
  sign(claims: AccessTokenClaims): Promise<string>;
  /** Returns null for anything that is not a valid, unexpired token we issued. */
  verify(token: string): Promise<AccessTokenClaims | null>;
}

/**
 * Short-lived access tokens.
 *
 * They are not revocable on their own - revocation happens by killing the
 * refresh session, after which no new access token can be minted. The TTL is
 * only 15 minutes: it bounds how long a stale role can be used. Two claims are
 * checked against the database on every request (`requireAuth`) and cut the
 * tokens already out there off at once: `sv`, the user's `sessionVersion` (a
 * password reset), and `fid`, the sign-in they belong to (a sign-out, an ended
 * device).
 */
export const createAccessTokenSigner = (secret: string): AccessTokenSigner => {
  const key = new TextEncoder().encode(secret);

  return {
    sign: (claims) =>
      new SignJWT({ role: claims.role, sv: claims.sv, fid: claims.fid })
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
        const fid = payload['fid'];
        if (
          typeof payload.sub !== 'string' ||
          payload.sub.length === 0 ||
          !role.success ||
          typeof sv !== 'number' ||
          !Number.isInteger(sv) ||
          sv < 0 ||
          typeof fid !== 'string' ||
          fid.length === 0
        ) {
          return null;
        }
        return { sub: payload.sub, role: role.data, sv, fid };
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

/** The SHA-256 hash under which a refresh token is stored and looked up. */
export const hashRefreshToken = (token: string): string => sha256Hex(token);
