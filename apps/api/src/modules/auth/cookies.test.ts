import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { createTestEnv } from '../../test/helpers.js';
import { ADD_PASSWORD_GRANT_TTL_SECONDS } from './add-password/grant.js';
import {
  CHALLENGE_COOKIE,
  challengeCookieOf,
  challengeCookieOptions,
  GRANT_COOKIE,
  GRANT_COOKIE_PATH,
  grantCookieOf,
  grantCookieOptions,
  REFRESH_COOKIE_PATH,
} from './cookies.js';
import { CHALLENGE_TTL_SECONDS } from './two-factor/challenge.js';

const requestWith = (cookies: Record<string, unknown> | undefined): Request =>
  ({ cookies }) as unknown as Request;

describe('the two-factor challenge cookie', () => {
  it('is httpOnly, Lax, short-lived and sent only where the sign-in is finished', () => {
    const options = challengeCookieOptions(createTestEnv());

    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      maxAge: CHALLENGE_TTL_SECONDS * 1000,
    });
    expect(CHALLENGE_TTL_SECONDS).toBe(5 * 60);
  });

  it('is Secure in production, and only there', () => {
    const production = { ...createTestEnv(), NODE_ENV: 'production' } as ReturnType<
      typeof createTestEnv
    >;

    expect(challengeCookieOptions(production).secure).toBe(true);
    expect(challengeCookieOptions(createTestEnv()).secure).toBe(false);
  });

  it('reads a string, and treats anything else as no challenge', () => {
    expect(challengeCookieOf(requestWith({ [CHALLENGE_COOKIE]: 'abc' }))).toBe('abc');
    // `cookie-parser` turns a value that starts with `j:` into an object.
    expect(challengeCookieOf(requestWith({ [CHALLENGE_COOKIE]: { a: 1 } }))).toBeUndefined();
    expect(challengeCookieOf(requestWith({}))).toBeUndefined();
    expect(challengeCookieOf(requestWith(undefined))).toBeUndefined();
  });
});

describe('the add-password grant cookie', () => {
  it('is httpOnly, Lax, ten minutes, and sent only to the one route that reads it', () => {
    expect(grantCookieOptions(createTestEnv())).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/account/password',
      maxAge: ADD_PASSWORD_GRANT_TTL_SECONDS * 1000,
    });
    expect(GRANT_COOKIE_PATH).toBe('/api/account/password');
    expect(ADD_PASSWORD_GRANT_TTL_SECONDS).toBe(10 * 60);
  });

  it('is Secure in production, and only there', () => {
    const production = { ...createTestEnv(), NODE_ENV: 'production' } as ReturnType<
      typeof createTestEnv
    >;

    expect(grantCookieOptions(production).secure).toBe(true);
    expect(grantCookieOptions(createTestEnv()).secure).toBe(false);
  });

  it('reads a string, and treats anything else as no grant', () => {
    expect(grantCookieOf(requestWith({ [GRANT_COOKIE]: 'abc' }))).toBe('abc');
    expect(grantCookieOf(requestWith({ [GRANT_COOKIE]: { a: 1 } }))).toBeUndefined();
    expect(grantCookieOf(requestWith({}))).toBeUndefined();
    expect(grantCookieOf(requestWith(undefined))).toBeUndefined();
  });
});
