import { randomUUID } from 'node:crypto';
import type { RequestMeta, SignInOutcome, UserLike } from '../auth.types.js';
import { toPublicUser } from '../public-user.js';
import type { IssuedTokens } from '../session/cookies.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { refreshExpiryOf } from '../session/session-lifetime.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  type AccessTokenSigner,
} from '../session/tokens.js';
import { createChallenge } from '../two-factor/challenge.js';

export interface SessionIssuingDependencies {
  readonly signer: AccessTokenSigner;
}

/**
 * The three steps every way of signing in shares: minting the tokens of one refresh row, starting a brand-new sign-in,
 * and deciding what a proven first factor turns into (a session, or a two-factor challenge). Built once per service,
 * with the signer that signs the access tokens.
 */
export const createSessionIssuing = ({ signer }: SessionIssuingDependencies) => {
  /**
   * Mint an access token and persist a new refresh session in the given family. `signedInAt` is when the sign-in
   * began: now for a new one, the sign-in's own for a renewal - it never moves (`session-lifetime.ts`).
   */
  const issueTokens = async (
    user: UserLike,
    familyId: string,
    meta: RequestMeta,
    signedInAt: Date,
    now: Date = new Date(),
  ): Promise<IssuedTokens> => {
    const refreshToken = generateRefreshToken();
    const expiresAt = refreshExpiryOf(signedInAt, now);

    await RefreshSessionModel.create({
      userId: user._id,
      tokenHash: hashRefreshToken(refreshToken),
      familyId,
      sessionVersion: user.sessionVersion,
      signedInAt,
      expiresAt,
      ...(meta.ip !== undefined ? { ip: meta.ip } : {}),
      ...(meta.userAgent !== undefined ? { userAgent: meta.userAgent } : {}),
    });

    const accessToken = await signer.sign({
      sub: user._id.toString(),
      role: user.role,
      sv: user.sessionVersion,
      fid: familyId,
    });
    return { accessToken, refreshToken, refreshExpiresAt: expiresAt };
  };

  /** Starts a brand-new sign-in (a new family of refresh tokens) for someone already fully proven. */
  const issueSession = (
    user: UserLike,
    meta: RequestMeta,
    continuing?: { readonly signedInAt: Date },
  ): Promise<IssuedTokens> => {
    // One instant: a new sign-in begins at the moment its first token is issued.
    const now = new Date();
    return issueTokens(user, randomUUID(), meta, continuing?.signedInAt ?? now, now);
  };

  /** The first factor is proven: a challenge for an account with two-factor on, a session for any other. */
  const startSignIn = async (user: UserLike, meta: RequestMeta): Promise<SignInOutcome> => {
    if (user.twoFactorEnabled) {
      return { kind: 'two_factor', challengeToken: await createChallenge(user) };
    }
    return { kind: 'session', user: toPublicUser(user), tokens: await issueSession(user, meta) };
  };

  return { issueTokens, issueSession, startSignIn };
};

/** What `createSessionIssuing` gives back: the three steps, for the use cases that are handed one of them. */
export type SessionIssuing = ReturnType<typeof createSessionIssuing>;
