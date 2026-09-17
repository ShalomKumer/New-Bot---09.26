import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  createGoogleOAuthClient,
  GOOGLE_AUTHORIZATION_ENDPOINT,
  GOOGLE_TOKEN_ENDPOINT,
  type GoogleAuthError,
  type GoogleOAuthClient,
} from './google-client.js';
import { codeChallengeOf } from './oauth-handshake.js';

const config = {
  clientId: 'client-id.apps.googleusercontent.com',
  clientSecret: 'super-secret-client-secret',
  redirectUri: 'http://localhost:3000/api/auth/google/callback',
};

const NONCE = 'n'.repeat(43);
const VERIFIER = 'v'.repeat(43);

type PrivateKey = Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];

let googleKey: PrivateKey;
let attackerKey: PrivateKey;
let jwks: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const google = await generateKeyPair('RS256');
  const attacker = await generateKeyPair('RS256');
  googleKey = google.privateKey;
  attackerKey = attacker.privateKey;
  jwks = createLocalJWKSet({
    keys: [{ ...(await exportJWK(google.publicKey)), kid: 'google-1', alg: 'RS256', use: 'sig' }],
  });
});

const baseClaims = (): JWTPayload & Record<string, unknown> => ({
  sub: '109876543210987654321',
  email: 'Shalom@Example.com',
  email_verified: true,
  name: 'Shalom K',
  nonce: NONCE,
});

interface TokenOptions {
  readonly claims?: Record<string, unknown>;
  readonly issuer?: string;
  readonly audience?: string;
  readonly key?: PrivateKey;
  readonly expiresIn?: string;
}

const idToken = async ({
  claims = {},
  issuer = 'https://accounts.google.com',
  audience = config.clientId,
  key,
  expiresIn = '1h',
}: TokenOptions = {}) =>
  new SignJWT({ ...baseClaims(), ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'google-1' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key ?? googleKey);

/** A fake token endpoint that records what it was sent. */
const fakeFetch = (respond: () => Response | Promise<Response>) => {
  const calls: { url: string; init: RequestInit }[] = [];
  const impl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    return respond();
  });
  return { impl: impl as unknown as typeof fetch, calls };
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const clientWith = (fetchImpl: typeof fetch): GoogleOAuthClient =>
  createGoogleOAuthClient({ config, fetchImpl, jwks });

const exchange = (client: GoogleOAuthClient) =>
  client.exchangeCode({ code: 'auth-code', codeVerifier: VERIFIER, nonce: NONCE });

const expectFailure = async (client: GoogleOAuthClient, reason: GoogleAuthError['reason']) => {
  await expect(exchange(client)).rejects.toMatchObject({ name: 'GoogleAuthError', reason });
};

describe('authorizationUrl', () => {
  it('sends the browser to Google with PKCE, state, nonce, and no secret', () => {
    const client = clientWith(fetch);
    const url = new URL(
      client.authorizationUrl({ state: 'the-state', nonce: NONCE, codeVerifier: VERIFIER }),
    );

    expect(url.origin + url.pathname).toBe(GOOGLE_AUTHORIZATION_ENDPOINT);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: config.clientId,
      redirect_uri: config.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state: 'the-state',
      nonce: NONCE,
      code_challenge: codeChallengeOf(VERIFIER),
      code_challenge_method: 'S256',
      access_type: 'online',
      prompt: 'select_account',
    });
    expect(url.toString()).not.toContain(config.clientSecret);
    expect(url.toString()).not.toContain(VERIFIER);
  });
});

describe('exchangeCode', () => {
  it('posts the code and verifier to the token endpoint and returns the verified profile', async () => {
    const { impl, calls } = fakeFetch(async () => jsonResponse({ id_token: await idToken() }));

    const profile = await exchange(clientWith(impl));

    expect(profile).toEqual({
      subject: '109876543210987654321',
      email: 'shalom@example.com',
      emailVerified: true,
      name: 'Shalom K',
    });

    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(GOOGLE_TOKEN_ENDPOINT);
    expect(call.init.method).toBe('POST');
    expect(Object.fromEntries(new URLSearchParams(call.init.body as string))).toEqual({
      code: 'auth-code',
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: 'authorization_code',
      code_verifier: VERIFIER,
    });
    expect(call.url).not.toContain(config.clientSecret);
    expect(call.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('reports an unverified email as such instead of trusting it', async () => {
    for (const value of [false, 'true', undefined, 1]) {
      const { impl } = fakeFetch(async () =>
        jsonResponse({ id_token: await idToken({ claims: { email_verified: value } }) }),
      );
      const profile = await exchange(clientWith(impl));
      expect(profile.emailVerified, `email_verified=${String(value)}`).toBe(false);
    }
  });

  it('accepts both issuer spellings Google has used', async () => {
    for (const issuer of ['https://accounts.google.com', 'accounts.google.com']) {
      const { impl } = fakeFetch(async () => jsonResponse({ id_token: await idToken({ issuer }) }));
      await expect(exchange(clientWith(impl))).resolves.toBeDefined();
    }
  });

  it('leaves the name undefined when Google does not send a usable one', async () => {
    for (const name of [undefined, '', '   ', 42]) {
      const { impl } = fakeFetch(async () =>
        jsonResponse({ id_token: await idToken({ claims: { name } }) }),
      );
      const profile = await exchange(clientWith(impl));
      expect(profile.name).toBeUndefined();
    }
  });

  it('fails when the token endpoint is unreachable, slow, or says no', async () => {
    const down = fakeFetch(() => {
      throw new TypeError('fetch failed');
    });
    await expectFailure(clientWith(down.impl), 'token_request_failed');

    const denied = fakeFetch(() => jsonResponse({ error: 'invalid_grant' }, 400));
    await expectFailure(clientWith(denied.impl), 'token_request_failed');

    const broken = fakeFetch(() => jsonResponse({ error: 'server_error' }, 500));
    await expectFailure(clientWith(broken.impl), 'token_request_failed');
  });

  it('fails when the token response carries no ID token', async () => {
    const empty = fakeFetch(() => jsonResponse({ access_token: 'abc' }));
    await expectFailure(clientWith(empty.impl), 'token_response_invalid');

    const notJson = fakeFetch(() => new Response('<html>', { status: 200 }));
    await expectFailure(clientWith(notJson.impl), 'token_response_invalid');

    const blank = fakeFetch(() => jsonResponse({ id_token: '' }));
    await expectFailure(clientWith(blank.impl), 'token_response_invalid');
  });

  it('rejects an ID token that is forged, for someone else, expired, or from elsewhere', async () => {
    const cases: [string, TokenOptions][] = [
      ['signed by another key', { key: attackerKey }],
      ['for another client', { audience: 'other-client.apps.googleusercontent.com' }],
      ['from another issuer', { issuer: 'https://accounts.evil.example' }],
      ['expired', { expiresIn: '-1s' }],
    ];
    for (const [label, options] of cases) {
      const { impl } = fakeFetch(async () => jsonResponse({ id_token: await idToken(options) }));
      await expect(exchange(clientWith(impl)), label).rejects.toMatchObject({
        reason: 'id_token_invalid',
      });
    }

    // alg=none: a token with no signature at all.
    const header = Buffer.from('{"alg":"none"}').toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ ...baseClaims(), iss: 'https://accounts.google.com', aud: config.clientId }),
    ).toString('base64url');
    const unsigned = fakeFetch(() => jsonResponse({ id_token: `${header}.${payload}.` }));
    await expectFailure(clientWith(unsigned.impl), 'id_token_invalid');
  });

  it('rejects an ID token whose nonce is not the one this browser started with', async () => {
    for (const nonce of ['x'.repeat(43), undefined]) {
      const { impl } = fakeFetch(async () =>
        jsonResponse({ id_token: await idToken({ claims: { nonce } }) }),
      );
      await expectFailure(clientWith(impl), 'nonce_mismatch');
    }
  });

  it('rejects an ID token without a subject or email', async () => {
    for (const claims of [{ sub: '' }, { sub: 12345 }, { email: '' }, { email: undefined }]) {
      const { impl } = fakeFetch(async () => jsonResponse({ id_token: await idToken({ claims }) }));
      await expectFailure(clientWith(impl), 'id_token_invalid');
    }
  });
});
