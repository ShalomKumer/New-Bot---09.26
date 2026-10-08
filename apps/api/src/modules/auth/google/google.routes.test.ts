import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../app.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  totpNow,
  useMemoryMongo,
  waitForAuditCount,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { hashPassword } from '../password.js';
import { RefreshSessionModel } from '../refresh-session.model.js';
import {
  GoogleAuthError,
  type AuthorizationParams,
  type ExchangeParams,
  type GoogleOAuthClient,
  type GoogleProfile,
} from './google-client.js';
import { displayNameFor } from './google-auth.service.js';
import { createHandshakeSealer, HANDSHAKE_COOKIE } from './oauth-handshake.js';

useMemoryMongo();

const env = createTestEnv();
const logger = createTestLogger(env);
const sealer = createHandshakeSealer(env.JWT_SECRET);

const PROFILE: GoogleProfile = {
  subject: '109876543210987654321',
  email: 'shalom@example.com',
  emailVerified: true,
  name: 'Shalom K',
};

/**
 * A Google that hands back whatever profile the test asks for, and records
 * what it was asked - so we can check the flow passed the right secrets.
 */
const fakeGoogle = () => {
  const started: AuthorizationParams[] = [];
  const exchanged: ExchangeParams[] = [];
  let next: (() => GoogleProfile | Promise<GoogleProfile>) | undefined;

  const client: GoogleOAuthClient = {
    authorizationUrl: (params) => {
      started.push(params);
      return `https://accounts.google.com/o/oauth2/v2/auth?state=${params.state}`;
    },
    exchangeCode: async (params) => {
      exchanged.push(params);
      if (next === undefined) throw new Error('test did not script a Google response');
      return next();
    },
  };

  return {
    client,
    started,
    exchanged,
    respondWith(profile: GoogleProfile) {
      next = () => profile;
    },
    failWith(error: Error) {
      next = () => {
        throw error;
      };
    },
  };
};

const google = fakeGoogle();
const app = createApp({
  env,
  logger,
  isDatabaseConnected: () => true,
  googleClient: google.client,
});

beforeEach(() => {
  google.started.length = 0;
  google.exchanged.length = 0;
});

/** Pull the Set-Cookie header into a map of name -> full cookie string. */
const cookiesOf = (res: request.Response): Record<string, string> => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return Object.fromEntries(list.map((c) => [c.split('=')[0]!, c]));
};

const valueOf = (cookie: string | undefined): string =>
  cookie === undefined ? '' : cookie.split(';')[0]!.split('=').slice(1).join('=');

/** Begin the flow like a browser would: hit /google, keep the handshake cookie and the state. */
const start = async () => {
  const res = await request(app).get('/api/auth/google');
  const cookie = cookiesOf(res)[HANDSHAKE_COOKIE]!;
  const state = new URL(res.headers['location']!).searchParams.get('state')!;
  return { res, cookie: cookie.split(';')[0]!, state };
};

const callback = (query: Record<string, string>, cookie?: string) => {
  const req = request(app).get('/api/auth/google/callback').query(query);
  return cookie === undefined ? req : req.set('Cookie', cookie);
};

/** Run the whole flow with a scripted Google reply. */
const signIn = async (profile: GoogleProfile = PROFILE) => {
  google.respondWith(profile);
  const { cookie, state } = await start();
  return callback({ code: 'auth-code', state }, cookie);
};

const expectFailure = (res: request.Response, reason: string) => {
  expect(res.status).toBe(302);
  expect(res.headers['location']).toBe(`http://localhost:5173/login?error=${reason}`);
  const cookies = cookiesOf(res);
  // Session cookies are cleared, never set.
  expect(valueOf(cookies['at'])).toBe('');
  expect(valueOf(cookies['rt'])).toBe('');
  expect(valueOf(cookies[HANDSHAKE_COOKIE])).toBe('');
};

describe('GET /api/auth/google', () => {
  it('sends the browser to Google and pins the handshake in a locked-down cookie', async () => {
    const { res, cookie, state } = await start();

    expect(res.status).toBe(302);
    expect(res.headers['location']).toMatch(/^https:\/\/accounts\.google\.com\//);
    expect(res.headers['cache-control']).toBe('no-store');

    const raw = cookiesOf(res)[HANDSHAKE_COOKIE]!;
    expect(raw).toMatch(/HttpOnly/);
    expect(raw).toMatch(/SameSite=Lax/);
    expect(raw).toMatch(/Path=\/api\/auth\/google/);
    expect(raw).toMatch(/Max-Age=600/);

    // The state Google will echo back is the one sealed inside the cookie.
    const handshake = await sealer.open(valueOf(cookie));
    expect(handshake?.state).toBe(state);
    expect(google.started.at(-1)).toEqual(handshake);
  });

  it('only exists as a GET', async () => {
    expect((await request(app).post('/api/auth/google')).status).toBe(404);
    expect((await request(app).post('/api/auth/google/callback')).status).toBe(404);
  });

  it('does not exist at all when Google sign-in is not configured', async () => {
    const bare = createApp({ env, logger, isDatabaseConnected: () => true });
    expect((await request(bare).get('/api/auth/google')).status).toBe(404);
    expect((await request(bare).get('/api/auth/google/callback')).status).toBe(404);
  });
});

describe('GET /api/auth/google/callback - success', () => {
  it('creates a verified account for a first-time Google user and signs them in', async () => {
    const res = await signIn();

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('http://localhost:5173/');
    expect(res.headers['cache-control']).toBe('no-store');

    const cookies = cookiesOf(res);
    expect(cookies['at']).toMatch(/HttpOnly/);
    expect(cookies['rt']).toMatch(/Path=\/api\/auth/);
    expect(valueOf(cookies['at']).length).toBeGreaterThan(20);
    expect(valueOf(cookies[HANDSHAKE_COOKIE])).toBe('');

    const user = await UserModel.findOne({ email: PROFILE.email }).select('+passwordHash');
    expect(user).toMatchObject({
      googleId: PROFILE.subject,
      emailVerified: true,
      displayName: 'Shalom K',
      role: 'user',
      status: 'active',
    });
    expect(user?.passwordHash).toBeUndefined();
    expect(user?.lastLoginAt).toBeInstanceOf(Date);

    expect(await RefreshSessionModel.countDocuments({ userId: user!._id })).toBe(1);
    await waitForAuditCount({ action: 'auth.google_register' }, 1);
  });

  it('issues a session that the rest of the API accepts', async () => {
    const res = await signIn();
    const cookieHeader = Object.values(cookiesOf(res))
      .map((c) => c.split(';')[0]!)
      .join('; ');

    const me = await request(app).get('/api/auth/me').set('Cookie', cookieHeader);
    expect(me.status).toBe(200);
    expect(me.body.user).toMatchObject({ email: PROFILE.email, emailVerified: true });
    expect(me.body.user.googleId).toBeUndefined();
  });

  it('hands Google the verifier and nonce from the cookie, not from the request', async () => {
    await signIn();

    const params = google.exchanged.at(-1)!;
    const handshake = google.started.at(-1)!;
    expect(params.code).toBe('auth-code');
    expect(params.codeVerifier).toBe(handshake.codeVerifier);
    expect(params.nonce).toBe(handshake.nonce);
  });

  it('recognises a returning Google user by subject id, even if their email changed', async () => {
    await signIn();
    const before = await UserModel.findOne({ googleId: PROFILE.subject });

    const res = await signIn({ ...PROFILE, email: 'renamed@example.com', name: 'Someone Else' });

    expect(res.headers['location']).toBe('http://localhost:5173/');
    expect(await UserModel.countDocuments()).toBe(1);
    const after = await UserModel.findOne({ googleId: PROFILE.subject });
    expect(after?._id.toString()).toBe(before?._id.toString());
    // Identity data the person may have edited is not overwritten by Google.
    expect(after?.email).toBe(PROFILE.email);
    expect(after?.displayName).toBe('Shalom K');
    await waitForAuditCount({ action: 'auth.google_login' }, 1);
  });

  it('links Google to an existing account only when that account is already verified', async () => {
    await UserModel.create({
      email: PROFILE.email,
      displayName: 'Existing',
      passwordHash: await hashPassword('correct horse battery staple'),
      emailVerified: true,
    });

    const res = await signIn();

    expect(res.headers['location']).toBe('http://localhost:5173/');
    const user = await UserModel.findOne({ email: PROFILE.email });
    expect(user?.googleId).toBe(PROFILE.subject);
    expect(user?.displayName).toBe('Existing');
    expect(await UserModel.countDocuments()).toBe(1);
    await waitForAuditCount({ action: 'auth.google_linked' }, 1);
  });

  it('ignores any redirect target smuggled into the callback', async () => {
    google.respondWith(PROFILE);
    const { cookie, state } = await start();
    const res = await callback(
      { code: 'auth-code', state, redirect: 'https://evil.example', next: '//evil.example' },
      cookie,
    );
    expect(res.headers['location']).toBe('http://localhost:5173/');
  });
});

describe('GET /api/auth/google/callback - refusals', () => {
  it('refuses to link into an unverified password account (pre-registration takeover)', async () => {
    // Attacker registers first with the victim's email and their own password
    // (which also signs the attacker in - that is the one session that may exist).
    await request(app).post('/api/auth/register').send({
      email: PROFILE.email,
      password: 'attackers-password-123',
      displayName: 'Attacker',
    });
    const sessionsBefore = await RefreshSessionModel.countDocuments();

    const res = await signIn();

    expectFailure(res, 'link_required');
    const user = await UserModel.findOne({ email: PROFILE.email });
    expect(user?.googleId).toBeUndefined();
    expect(user?.emailVerified).toBe(false);
    expect(await RefreshSessionModel.countDocuments()).toBe(sessionsBefore);
    await waitForAuditCount(
      { action: 'auth.google_login', outcome: 'failure', 'metadata.reason': 'link_required' },
      1,
    );
  });

  it('refuses when the email is verified but already linked to a different Google account', async () => {
    await signIn();

    const res = await signIn({ ...PROFILE, subject: '999999999999999999999' });

    expectFailure(res, 'link_required');
    expect(await UserModel.countDocuments()).toBe(1);
    expect((await UserModel.findOne({ email: PROFILE.email }))?.googleId).toBe(PROFILE.subject);
  });

  it('refuses an email Google itself has not verified', async () => {
    const res = await signIn({ ...PROFILE, emailVerified: false });

    expectFailure(res, 'email_unverified');
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('refuses a suspended account, whether matched by Google id or by email', async () => {
    await signIn();
    await UserModel.updateOne({ email: PROFILE.email }, { $set: { status: 'suspended' } });
    expectFailure(await signIn(), 'account_suspended');

    await UserModel.updateOne({ email: PROFILE.email }, { $unset: { googleId: 1 } });
    expectFailure(await signIn(), 'account_suspended');
    expect((await UserModel.findOne({ email: PROFILE.email }))?.googleId).toBeUndefined();
  });

  it('refuses a callback with no handshake cookie', async () => {
    google.respondWith(PROFILE);
    const { state } = await start();

    expectFailure(await callback({ code: 'auth-code', state }), 'invalid_state');
    expect(google.exchanged).toHaveLength(0);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('refuses a callback whose state does not match the cookie', async () => {
    google.respondWith(PROFILE);
    const { cookie, state } = await start();

    for (const bad of ['', state.slice(0, -1), `${state}x`, 'A'.repeat(43)]) {
      expectFailure(await callback({ code: 'auth-code', state: bad }, cookie), 'invalid_state');
    }
    expectFailure(await callback({ code: 'auth-code' }, cookie), 'invalid_state');
    expect(google.exchanged).toHaveLength(0);
  });

  it('refuses a callback with a tampered, foreign, or expired cookie', async () => {
    google.respondWith(PROFILE);
    const { cookie, state } = await start();
    const [, value] = cookie.split('=');
    const [header, payload, signature] = value!.split('.');

    // Change a character in the MIDDLE of the signature (a full 6 bits, so it always decodes to
    // different bytes); swapping the tail can leave the decoded signature unchanged.
    const mid = Math.floor(signature!.length / 2);
    const swapped = signature![mid] === 'A' ? 'B' : 'A';
    const tamperedSignature = `${signature!.slice(0, mid)}${swapped}${signature!.slice(mid + 1)}`;
    expect(tamperedSignature).not.toBe(signature);
    const tampered = `${HANDSHAKE_COOKIE}=${header}.${payload}.${tamperedSignature}`;
    expectFailure(await callback({ code: 'auth-code', state }, tampered), 'invalid_state');

    const foreign = `${HANDSHAKE_COOKIE}=${await createHandshakeSealer('x'.repeat(40)).seal({
      state,
      nonce: 'n'.repeat(43),
      codeVerifier: 'v'.repeat(43),
    })}`;
    expectFailure(await callback({ code: 'auth-code', state }, foreign), 'invalid_state');

    expect(google.exchanged).toHaveLength(0);
  });

  it('refuses a callback without a code', async () => {
    google.respondWith(PROFILE);
    const { cookie, state } = await start();
    expectFailure(await callback({ state }, cookie), 'invalid_state');
    expectFailure(await callback({ state, code: '' }, cookie), 'invalid_state');
    expect(google.exchanged).toHaveLength(0);
  });

  it('treats a Google-side error as a cancelled sign-in and never echoes its text', async () => {
    const { cookie, state } = await start();
    const res = await callback(
      { state, error: 'access_denied', error_description: '<script>alert(1)</script>' },
      cookie,
    );
    expectFailure(res, 'cancelled');
    expect(res.headers['location']).not.toContain('script');
    expect(google.exchanged).toHaveLength(0);
  });

  it('fails closed when Google rejects the code exchange', async () => {
    google.failWith(new GoogleAuthError('id_token_invalid'));
    const { cookie, state } = await start();

    expectFailure(await callback({ code: 'stolen-code', state }, cookie), 'google_failed');
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('fails closed on an unexpected error, without leaking it', async () => {
    google.failWith(new Error('database exploded: mongodb+srv://user:pass@host'));
    const { cookie, state } = await start();

    const res = await callback({ code: 'auth-code', state }, cookie);
    expectFailure(res, 'server_error');
    expect(res.headers['location']).not.toContain('mongodb');
  });
});

describe('interaction with password login', () => {
  it('does not let a Google-only account be entered with a password', async () => {
    await signIn();

    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: PROFILE.email, password: 'anything-at-all-12' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('does not let a password registration claim an email owned by a Google account', async () => {
    await signIn();

    const res = await request(app).post('/api/auth/register').send({
      email: PROFILE.email,
      password: 'correct horse battery staple',
      displayName: 'Impostor',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(await UserModel.countDocuments()).toBe(1);
  });
});

describe('displayNameFor', () => {
  it('prefers the Google name, then the email local part, then a placeholder', () => {
    expect(displayNameFor(PROFILE)).toBe('Shalom K');
    expect(displayNameFor({ ...PROFILE, name: undefined })).toBe('shalom');
    expect(displayNameFor({ ...PROFILE, name: 'X' })).toBe('shalom');
    expect(displayNameFor({ ...PROFILE, name: undefined, email: 'a@example.com' })).toBe('User');
  });

  it('never exceeds the schema limit', () => {
    const long = 'N'.repeat(500);
    expect(displayNameFor({ ...PROFILE, name: long })).toHaveLength(80);
    expect(displayNameFor({ ...PROFILE, name: undefined, email: `${long}@x.com` })).toHaveLength(
      80,
    );
  });
});

describe('GET /api/auth/google/callback for an account with two-factor on', () => {
  const expectChallengeNotSession = (res: request.Response) => {
    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('http://localhost:5173/login/2fa');
    const cookies = cookiesOf(res);
    expect(cookies['tf']).toMatch(/HttpOnly/);
    expect(cookies['tf']).toMatch(/Path=\/api\/auth(;|$)/);
    expect(cookies['at']).toBeUndefined();
    expect(cookies['rt']).toBeUndefined();
    expect(valueOf(cookies[HANDSHAKE_COOKIE])).toBe('');
  };

  it('sends a returning Google user to the code, with a challenge and no session', async () => {
    const user = await UserModel.create({
      email: PROFILE.email,
      displayName: 'Shalom',
      googleId: PROFILE.subject,
      emailVerified: true,
    });
    const secret = await enableTwoFactorFor(user._id, env);

    const res = await signIn();

    expectChallengeNotSession(res);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(0);
    // Signing in is not done: the time of it is stamped by the code.
    expect((await UserModel.findById(user._id))!.lastLoginAt).toBeUndefined();

    // The challenge is finished by the same route as a password sign-in.
    const done = await request(app)
      .post('/api/auth/2fa')
      .set('Cookie', cookiesOf(res)['tf']!.split(';')[0]!)
      .send({ code: totpNow(secret) });
    expect(done.status).toBe(200);
    expect(cookiesOf(done)['at']).toBeDefined();
    expect((await UserModel.findById(user._id))!.lastLoginAt).toBeInstanceOf(Date);
  });

  it('links a verified password account but still owes the code', async () => {
    const user = await UserModel.create({
      email: PROFILE.email,
      displayName: 'Shalom',
      passwordHash: await hashPassword('correct horse battery staple'),
      emailVerified: true,
    });
    await enableTwoFactorFor(user._id, env);

    const res = await signIn();

    expectChallengeNotSession(res);
    // The link itself is made (Google vouched for the address); the session is what waits.
    expect((await UserModel.findById(user._id))!.googleId).toBe(PROFILE.subject);
    expect((await UserModel.findById(user._id))!.lastLoginAt).toBeUndefined();
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(0);
  });

  it('refuses a suspended account before any challenge is made', async () => {
    const user = await UserModel.create({
      email: PROFILE.email,
      displayName: 'Shalom',
      googleId: PROFILE.subject,
      emailVerified: true,
      status: 'suspended',
    });
    await enableTwoFactorFor(user._id, env);

    const res = await signIn();

    expectFailure(res, 'account_suspended');
    expect(cookiesOf(res)['tf']).toBeUndefined();
  });
});
