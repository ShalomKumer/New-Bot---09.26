import { describe, expect, it } from 'vitest';
import { SignJWT } from 'jose';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createAccessTokenSigner,
  generateRefreshToken,
  hashRefreshToken,
} from './tokens.js';

const SECRET = 'test-only-jwt-secret-that-is-at-least-32-chars-long';
const signer = createAccessTokenSigner(SECRET);

describe('access tokens', () => {
  it('round-trips subject, role and session version', async () => {
    const token = await signer.sign({ sub: 'user-1', role: 'admin', sv: 3, fid: 'family-1' });
    expect(await signer.verify(token)).toEqual({
      sub: 'user-1',
      role: 'admin',
      sv: 3,
      fid: 'family-1',
    });
  });

  it('rejects a token signed with a different secret', async () => {
    const other = createAccessTokenSigner('a-completely-different-secret-value-32chars');
    const token = await other.sign({ sub: 'user-1', role: 'user', sv: 0, fid: 'family-1' });
    expect(await signer.verify(token)).toBeNull();
  });

  it('rejects a tampered token', async () => {
    const token = await signer.sign({ sub: 'user-1', role: 'user', sv: 0, fid: 'family-1' });
    const [header, payload, signature] = token.split('.');
    // Flip the role to admin in the payload; the signature no longer matches.
    const forged = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(payload!, 'base64url').toString()),
        role: 'admin',
      }),
    ).toString('base64url');
    expect(await signer.verify(`${header}.${forged}.${signature}`)).toBeNull();
  });

  it('rejects garbage, empty, and truncated tokens', async () => {
    expect(await signer.verify('')).toBeNull();
    expect(await signer.verify('not.a.jwt')).toBeNull();
    const token = await signer.sign({ sub: 'user-1', role: 'user', sv: 0, fid: 'family-1' });
    expect(await signer.verify(token.slice(0, -5))).toBeNull();
  });

  it('rejects an expired token', async () => {
    const key = new TextEncoder().encode(SECRET);
    const expired = await new SignJWT({ role: 'user', sv: 0, fid: 'family-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('automatic-trading')
      .setAudience('automatic-trading/api')
      .setIssuedAt(Math.floor(Date.now() / 1000) - ACCESS_TOKEN_TTL_SECONDS - 60)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1)
      .sign(key);
    expect(await signer.verify(expired)).toBeNull();
  });

  it('rejects a token for a different issuer or audience', async () => {
    const key = new TextEncoder().encode(SECRET);
    const wrongIssuer = await new SignJWT({ role: 'user', sv: 0, fid: 'family-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('someone-else')
      .setAudience('automatic-trading/api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(key);
    expect(await signer.verify(wrongIssuer)).toBeNull();
  });

  it('rejects the "none" algorithm', async () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: 'user-1',
        role: 'admin',
        sv: 0,
        iss: 'automatic-trading',
        aud: 'automatic-trading/api',
      }),
    ).toString('base64url');
    expect(await signer.verify(`${header}.${payload}.`)).toBeNull();
  });

  it('rejects a valid signature carrying an unknown role', async () => {
    const key = new TextEncoder().encode(SECRET);
    const token = await new SignJWT({ role: 'superuser', sv: 0, fid: 'family-1' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('automatic-trading')
      .setAudience('automatic-trading/api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(key);
    expect(await signer.verify(token)).toBeNull();
  });
});

describe('access tokens - session version', () => {
  const signedWith = (claims: Record<string, unknown>) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('automatic-trading')
      .setAudience('automatic-trading/api')
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(SECRET));

  it('rejects a validly signed token that carries no session version', async () => {
    expect(await signer.verify(await signedWith({ role: 'user' }))).toBeNull();
  });

  it('rejects a session version that is not a non-negative integer', async () => {
    for (const sv of [-1, 1.5, '0', null, Number.NaN]) {
      expect(await signer.verify(await signedWith({ role: 'user', sv }))).toBeNull();
    }
  });
});

describe('refresh tokens', () => {
  it('are long, random, and URL-safe', () => {
    const token = generateRefreshToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('are unique', () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateRefreshToken));
    expect(tokens.size).toBe(1000);
  });

  it('hash deterministically and irreversibly', () => {
    const token = generateRefreshToken();
    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
    expect(hashRefreshToken(token)).not.toContain(token);
    expect(hashRefreshToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashRefreshToken(token)).not.toBe(hashRefreshToken(`${token}x`));
  });
});
