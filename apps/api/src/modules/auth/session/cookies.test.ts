import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CookieOptions, Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { createTestEnv } from '../../../test/helpers.js';
import { ADD_PASSWORD_GRANT_TTL_SECONDS } from '../add-password/grant.js';
import {
  ACCESS_COOKIE,
  CHALLENGE_COOKIE,
  challengeCookieOf,
  challengeCookieOptions,
  clearAllCookies,
  GRANT_COOKIE,
  GRANT_COOKIE_PATH,
  grantCookieOf,
  grantCookieOptions,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  refreshCookieOptions,
} from './cookies.js';
import { HANDSHAKE_COOKIE, HANDSHAKE_COOKIE_PATH } from '../google/oauth-handshake.js';
import { CHALLENGE_TTL_SECONDS } from '../two-factor/challenge.js';

const requestWith = (cookies: Record<string, unknown> | undefined): Request =>
  ({ cookies }) as unknown as Request;

describe('the refresh cookie', () => {
  const now = new Date('2026-10-01T12:00:00.000Z');

  it('lives exactly as long as its session, so the browser stops presenting what the server refuses', () => {
    const options = refreshCookieOptions(
      createTestEnv(),
      new Date(now.getTime() + 7 * 86_400_000),
      now,
    );

    expect(options).toMatchObject({
      httpOnly: true,
      sameSite: 'lax',
      path: REFRESH_COOKIE_PATH,
      maxAge: 7 * 86_400_000,
    });
  });

  it('is never given a negative age: a session that is over leaves a cookie that expires at once', () => {
    expect(refreshCookieOptions(createTestEnv(), new Date(now.getTime() - 1), now).maxAge).toBe(0);
    expect(refreshCookieOptions(createTestEnv(), now, now).maxAge).toBe(0);
  });
});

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

/** What a browser needs to drop a cookie: its name and the path it was set at. */
const clearedBy = (clear: (res: Response) => void): { name: string; options: CookieOptions }[] => {
  const calls: { name: string; options: CookieOptions }[] = [];
  const res = {
    clearCookie: (name: string, options: CookieOptions) => calls.push({ name, options }),
  } as unknown as Response;
  clear(res);
  return calls;
};

describe('clearAllCookies (iron rule S9: nothing of the person is left on the device)', () => {
  it('clears every cookie the API sets, each at the path it was set at', () => {
    const calls = clearedBy((res) => clearAllCookies(res, createTestEnv()));

    expect(Object.fromEntries(calls.map((c) => [c.name, c.options.path]))).toEqual({
      [ACCESS_COOKIE]: '/',
      [REFRESH_COOKIE]: REFRESH_COOKIE_PATH,
      [CHALLENGE_COOKIE]: REFRESH_COOKIE_PATH,
      [GRANT_COOKIE]: GRANT_COOKIE_PATH,
      [HANDSHAKE_COOKIE]: HANDSHAKE_COOKIE_PATH,
    });
    // The browser drops a cookie only if the attributes match the ones it was set with.
    for (const { options } of calls) {
      expect(options).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: false });
    }
  });

  it('is Secure in production, as the cookies it clears are', () => {
    const production = { ...createTestEnv(), NODE_ENV: 'production' } as ReturnType<
      typeof createTestEnv
    >;

    for (const { options } of clearedBy((res) => clearAllCookies(res, production))) {
      expect(options.secure).toBe(true);
    }
  });

  // A cookie that is set but not in the list above would stay on the device after sign-out.
  it('names every cookie the source sets: a new one fails here until it is cleared too', () => {
    const named: Record<string, string> = {
      ACCESS_COOKIE,
      REFRESH_COOKIE,
      CHALLENGE_COOKIE,
      GRANT_COOKIE,
      HANDSHAKE_COOKIE,
    };
    const sourceRoot = join(__dirname, '../../..');
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(join(dir, entry.name))
          : entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')
            ? [join(dir, entry.name)]
            : [],
      );

    const setBy: string[] = [];
    for (const file of walk(sourceRoot)) {
      const text = readFileSync(file, 'utf-8');
      // A cookie set by hand would not be seen by the scan below: there is no reason to, so it fails here.
      expect(text, `${file} writes a Set-Cookie header by hand`).not.toMatch(
        /\.(append|setHeader|set|header)\(\s*['"]set-cookie/i,
      );
      for (const match of text.matchAll(/\.cookie\(\s*([^,\s)]+)/g)) {
        setBy.push(match[1] as string);
      }
    }

    expect(setBy.length).toBeGreaterThanOrEqual(Object.keys(named).length);
    for (const constant of setBy) {
      expect(
        Object.keys(named),
        `${constant} is set but not cleared: add it to clearAllCookies and to this list`,
      ).toContain(constant);
    }
    const cleared = clearedBy((res) => clearAllCookies(res, createTestEnv())).map((c) => c.name);
    expect(cleared.sort()).toEqual(Object.values(named).sort());
  });
});
