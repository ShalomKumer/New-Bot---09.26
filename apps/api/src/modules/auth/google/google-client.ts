import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { GoogleOAuthConfig } from '../../../platform/env.js';
import { codeChallengeOf } from './oauth-handshake.js';

/**
 * Google's OpenID Connect endpoints. Fixed rather than fetched from the
 * discovery document so boot never depends on an extra network call.
 * Source: https://accounts.google.com/.well-known/openid-configuration
 */
export const GOOGLE_AUTHORIZATION_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
export const GOOGLE_JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs';
/** Google has historically used both spellings; both are legitimate. */
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'] as const;

const TOKEN_REQUEST_TIMEOUT_MS = 10_000;

/** What we learn about the person - already verified as coming from Google. */
export interface GoogleProfile {
  /** Google's stable, unique subject id. The ONLY thing we identify a Google user by. */
  readonly subject: string;
  readonly email: string;
  /** Whether GOOGLE vouches for the email. Unverified emails must never link accounts. */
  readonly emailVerified: boolean;
  readonly name: string | undefined;
}

export type GoogleAuthFailure =
  'token_request_failed' | 'token_response_invalid' | 'id_token_invalid' | 'nonce_mismatch';

export class GoogleAuthError extends Error {
  readonly reason: GoogleAuthFailure;

  constructor(reason: GoogleAuthFailure) {
    super(`Google sign-in failed: ${reason}`);
    this.name = 'GoogleAuthError';
    this.reason = reason;
  }
}

export interface AuthorizationParams {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
}

export interface ExchangeParams {
  readonly code: string;
  readonly codeVerifier: string;
  readonly nonce: string;
}

/**
 * The seam between our routes and Google. The real implementation talks HTTP;
 * tests substitute a fake, so the whole login flow is exercised without a
 * network and without real credentials.
 */
export interface GoogleOAuthClient {
  authorizationUrl(params: AuthorizationParams): string;
  /** Redeems the code and returns the verified identity, or throws GoogleAuthError. */
  exchangeCode(params: ExchangeParams): Promise<GoogleProfile>;
}

export interface GoogleOAuthClientDependencies {
  readonly config: GoogleOAuthConfig;
  /** Injected so tests can fake the token endpoint. */
  readonly fetchImpl?: typeof fetch;
  /** Injected so tests can sign ID tokens with their own key. */
  readonly jwks?: JWTVerifyGetKey;
}

export const createGoogleOAuthClient = ({
  config,
  fetchImpl = fetch,
  jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URI)),
}: GoogleOAuthClientDependencies): GoogleOAuthClient => ({
  authorizationUrl: ({ state, nonce, codeVerifier }) => {
    const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
    url.search = new URLSearchParams({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: codeChallengeOf(codeVerifier),
      code_challenge_method: 'S256',
      // We only need identity, never an offline refresh token for Google APIs.
      access_type: 'online',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  },

  exchangeCode: async ({ code, codeVerifier, nonce }) => {
    let response: Response;
    try {
      response = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        // The client secret travels in the body of a server-to-server POST,
        // never in a URL where it could end up in a log.
        body: new URLSearchParams({
          code,
          client_id: config.clientId,
          client_secret: config.clientSecret,
          redirect_uri: config.redirectUri,
          grant_type: 'authorization_code',
          code_verifier: codeVerifier,
        }).toString(),
        signal: AbortSignal.timeout(TOKEN_REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new GoogleAuthError('token_request_failed');
    }

    if (!response.ok) {
      throw new GoogleAuthError('token_request_failed');
    }

    let idToken: unknown;
    try {
      const body = (await response.json()) as { id_token?: unknown };
      idToken = body.id_token;
    } catch {
      throw new GoogleAuthError('token_response_invalid');
    }
    if (typeof idToken !== 'string' || idToken.length === 0) {
      throw new GoogleAuthError('token_response_invalid');
    }

    // The ID token is a JWT signed by Google. Verifying it here (signature,
    // issuer, audience, expiry) means we never trust a bare JSON claim.
    let claims: Record<string, unknown>;
    try {
      const { payload } = await jwtVerify(idToken, jwks, {
        issuer: [...GOOGLE_ISSUERS],
        audience: config.clientId,
        algorithms: ['RS256'],
      });
      claims = payload;
    } catch {
      throw new GoogleAuthError('id_token_invalid');
    }

    if (claims['nonce'] !== nonce) {
      throw new GoogleAuthError('nonce_mismatch');
    }

    const subject = claims['sub'];
    const email = claims['email'];
    if (typeof subject !== 'string' || subject.length === 0) {
      throw new GoogleAuthError('id_token_invalid');
    }
    if (typeof email !== 'string' || email.length === 0) {
      throw new GoogleAuthError('id_token_invalid');
    }

    const name = claims['name'];
    return {
      subject,
      email: email.trim().toLowerCase(),
      // Strictly the boolean true. Google sends a boolean; anything else is not a "yes".
      emailVerified: claims['email_verified'] === true,
      name: typeof name === 'string' && name.trim().length > 0 ? name.trim() : undefined,
    };
  },
});
