import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAccessTokenSigner } from '../session/tokens.js';
import {
  codeChallengeOf,
  createHandshake,
  createHandshakeSealer,
  HANDSHAKE_TTL_SECONDS,
  stateMatches,
} from './oauth-handshake.js';

const SECRET = 'test-only-jwt-secret-that-is-at-least-32-chars-long';

describe('createHandshake', () => {
  it('produces three independent 256-bit values, fresh every time', () => {
    const a = createHandshake();
    const b = createHandshake();

    for (const value of [a.state, a.nonce, a.codeVerifier]) {
      expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
    expect(new Set([a.state, a.nonce, a.codeVerifier]).size).toBe(3);
    expect(a.state).not.toBe(b.state);
    expect(a.nonce).not.toBe(b.nonce);
    expect(a.codeVerifier).not.toBe(b.codeVerifier);
  });
});

describe('codeChallengeOf', () => {
  it('is the base64url SHA-256 of the verifier (PKCE S256)', () => {
    // Worked example from RFC 7636 appendix B.
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    expect(codeChallengeOf(verifier)).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    expect(codeChallengeOf(verifier)).toBe(
      createHash('sha256').update(verifier).digest('base64url'),
    );
  });
});

describe('stateMatches', () => {
  it('accepts only the exact string', () => {
    expect(stateMatches('abc', 'abc')).toBe(true);
    expect(stateMatches('abc', 'abd')).toBe(false);
    expect(stateMatches('abc', 'ab')).toBe(false);
    expect(stateMatches('abc', 'abcd')).toBe(false);
    expect(stateMatches('abc', '')).toBe(false);
  });

  it('rejects anything that is not a string, including arrays from repeated params', () => {
    expect(stateMatches('abc', undefined)).toBe(false);
    expect(stateMatches('abc', null)).toBe(false);
    expect(stateMatches('abc', ['abc'])).toBe(false);
    expect(stateMatches('abc', { toString: () => 'abc' })).toBe(false);
  });
});

describe('handshake sealer', () => {
  const sealer = createHandshakeSealer(SECRET);

  it('round-trips a handshake', async () => {
    const handshake = createHandshake();
    const opened = await sealer.open(await sealer.seal(handshake));
    expect(opened).toEqual(handshake);
  });

  it('expires after the handshake TTL', async () => {
    expect(HANDSHAKE_TTL_SECONDS).toBe(600);
    const sealed = await sealer.seal(createHandshake());
    const [, payloadB64] = sealed.split('.');
    const payload = JSON.parse(Buffer.from(payloadB64!, 'base64url').toString()) as {
      exp: number;
      iat: number;
    };
    expect(payload.exp - payload.iat).toBe(HANDSHAKE_TTL_SECONDS);
  });

  it('refuses a tampered, missing, or garbage cookie', async () => {
    const sealed = await sealer.seal(createHandshake());
    const [header, payload, signature] = sealed.split('.');

    expect(await sealer.open(undefined)).toBeNull();
    expect(await sealer.open('')).toBeNull();
    expect(await sealer.open('not-a-jwt')).toBeNull();
    expect(await sealer.open(`${header}.${payload}.`)).toBeNull();

    // Change a character in the MIDDLE of the signature: every char there carries a full 6 bits,
    // so a different char always decodes to different bytes. (The last char carries only 4 bits,
    // so swapping the tail can leave the decoded signature unchanged.)
    const mid = Math.floor(signature!.length / 2);
    const swapped = signature![mid] === 'A' ? 'B' : 'A';
    const tampered = `${signature!.slice(0, mid)}${swapped}${signature!.slice(mid + 1)}`;
    expect(tampered).not.toBe(signature);
    expect(await sealer.open(`${header}.${payload}.${tampered}`)).toBeNull();

    // Swap the state inside the payload and keep the original signature.
    const forgedPayload = Buffer.from(
      JSON.stringify({
        ...(JSON.parse(Buffer.from(payload!, 'base64url').toString()) as object),
        st: 'A'.repeat(43),
      }),
    ).toString('base64url');
    expect(await sealer.open(`${header}.${forgedPayload}.${signature}`)).toBeNull();
  });

  it('refuses a handshake sealed with a different secret', async () => {
    const other = createHandshakeSealer('another-secret-that-is-also-at-least-32-chars');
    expect(await sealer.open(await other.seal(createHandshake()))).toBeNull();
  });

  it('is never interchangeable with an access token, even with the same secret', async () => {
    const accessTokens = createAccessTokenSigner(SECRET);

    const accessToken = await accessTokens.sign({
      sub: 'user-1',
      role: 'admin',
      sv: 0,
      fid: 'family-1',
    });
    expect(await sealer.open(accessToken)).toBeNull();

    const sealed = await sealer.seal(createHandshake());
    expect(await accessTokens.verify(sealed)).toBeNull();
  });

  it('refuses a payload whose fields are not well-formed tokens', async () => {
    // Bypass seal() to build a validly signed JWT with junk inside.
    const { SignJWT } = await import('jose');
    const key = new TextEncoder().encode(SECRET);
    const junk = await new SignJWT({ st: 'short', no: 'x', cv: 42 })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer('automatic-trading')
      .setAudience('automatic-trading/oauth-handshake')
      .setIssuedAt()
      .setExpirationTime('10m')
      .sign(key);
    expect(await sealer.open(junk)).toBeNull();
  });

  describe('the add-password intent', () => {
    const ACCOUNT = '65f1a2b3c4d5e6f708192a3b';

    it('round-trips the account it was made for, and is absent otherwise', async () => {
      const plain = createHandshake();
      expect((await sealer.open(await sealer.seal(plain)))?.addPasswordFor).toBeUndefined();

      const adding = { ...createHandshake(), addPasswordFor: ACCOUNT };
      expect(await sealer.open(await sealer.seal(adding))).toEqual(adding);
    });

    it.each([
      ['too short', 'abc'],
      ['not hex', 'z'.repeat(24)],
      ['upper-case hex', 'A'.repeat(24)],
      ['too long', 'a'.repeat(25)],
      ['an operator object', { $ne: null }],
      ['a number', 12],
    ])(
      'fails closed when the account is %s: never read as an ordinary sign-in',
      async (_name, ap) => {
        const { SignJWT } = await import('jose');
        const key = new TextEncoder().encode(SECRET);
        const base = createHandshake();
        const forged = await new SignJWT({
          st: base.state,
          no: base.nonce,
          cv: base.codeVerifier,
          ap,
        })
          .setProtectedHeader({ alg: 'HS256' })
          .setIssuer('automatic-trading')
          .setAudience('automatic-trading/oauth-handshake')
          .setIssuedAt()
          .setExpirationTime('10m')
          .sign(key);
        expect(await sealer.open(forged)).toBeNull();
      },
    );

    it('cannot be added to a sealed handshake afterwards', async () => {
      const sealed = await sealer.seal(createHandshake());
      const [header, payload, signature] = sealed.split('.');
      const body = JSON.parse(Buffer.from(payload!, 'base64url').toString('utf8')) as object;
      const tampered = Buffer.from(JSON.stringify({ ...body, ap: ACCOUNT })).toString('base64url');
      expect(await sealer.open(`${header}.${tampered}.${signature}`)).toBeNull();
    });
  });
});
