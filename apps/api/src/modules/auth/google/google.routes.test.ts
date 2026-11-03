import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import request from 'supertest';
import { createApp } from '../../../app.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  gate,
  interceptUserLookups,
  totpNow,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { ConsentModel } from '../../legal/consent.model.js';
import { EmailChangeUndoTokenModel } from '../../account/email-change/email-change-undo-token.model.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../../users/user.model.js';
import { AddPasswordGrantModel } from '../add-password/grant.model.js';
import { findAddPasswordGrant } from '../add-password/grant.js';
import { hashPassword } from '../password/password.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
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
  let next: ((params: ExchangeParams) => GoogleProfile | Promise<GoogleProfile>) | undefined;

  const client: GoogleOAuthClient = {
    authorizationUrl: (params) => {
      started.push(params);
      return `https://accounts.google.com/o/oauth2/v2/auth?state=${params.state}`;
    },
    exchangeCode: async (params) => {
      exchanged.push(params);
      if (next === undefined) throw new Error('test did not script a Google response');
      return next(params);
    },
  };

  return {
    client,
    started,
    exchanged,
    respondWith(profile: GoogleProfile) {
      next = () => profile;
    },
    /** For callbacks that come from different Google accounts: the code decides who answers. */
    respondByCode(profiles: Record<string, GoogleProfile>) {
      next = ({ code }) => {
        const profile = profiles[code];
        if (profile === undefined)
          throw new Error(`test did not script a Google reply for ${code}`);
        return profile;
      };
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

afterEach(() => {
  vi.restoreAllMocks();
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
    // A brand-new account has no password: the site asks for one right after the registration.
    expect(res.headers['location']).toBe(
      'http://localhost:5173/account/add-password?from=register',
    );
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
    await waitForAuditCount({ action: 'auth.google_register', actorUserId: user!._id }, 1);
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

  it('ends the sign-in the browser held before, whoever’s it was (iron rule S5)', async () => {
    const earlier = await request(app).post('/api/auth/register').send({
      email: 'earlier@example.com',
      password: 'correct horse battery staple',
      displayName: 'Earlier',
      legal: ACCEPTED_LEGAL,
    });
    const held = Object.values(cookiesOf(earlier))
      .map((c) => c.split(';')[0]!)
      .join('; ');
    const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);
    expect((await me(held)).status).toBe(200);

    google.respondWith(PROFILE);
    const { cookie, state } = await start();
    const res = await callback({ code: 'auth-code', state }, `${cookie}; ${held}`);

    expect(res.status).toBe(302);
    expect((await me(held)).status).toBe(401);
    const now = Object.values(cookiesOf(res))
      .map((c) => c.split(';')[0]!)
      .join('; ');
    expect((await me(now)).status).toBe(200);
  });

  it('leaves a brand-new account closed - it has accepted nothing - until it passes the accept route', async () => {
    const res = await signIn();
    const cookie = Object.values(cookiesOf(res))
      .map((c) => c.split(';')[0]!)
      .join('; ');

    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.body.user.legalPending).toEqual(['terms', 'privacy']);
    const closed = await request(app).get('/api/bots').set('Cookie', cookie);
    expect(closed.status).toBe(403);
    expect(closed.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');

    const accepted = await request(app)
      .post('/api/legal/accept')
      .set('Cookie', cookie)
      .send(ACCEPTED_LEGAL);
    expect(accepted.status).toBe(200);
    expect((await request(app).get('/api/bots').set('Cookie', cookie)).status).toBe(200);
    const user = await UserModel.findOne({ email: PROFILE.email });
    expect(await ConsentModel.countDocuments({ userId: user!._id, via: 'accept' })).toBe(2);
  });

  it('leaves a returning Google account as it was: no new question, no new row', async () => {
    await signIn();
    const second = await signIn();
    const cookie = Object.values(cookiesOf(second))
      .map((c) => c.split(';')[0]!)
      .join('; ');
    await request(app).post('/api/legal/accept').set('Cookie', cookie).send(ACCEPTED_LEGAL);
    const third = await signIn();
    const again = Object.values(cookiesOf(third))
      .map((c) => c.split(';')[0]!)
      .join('; ');

    expect((await request(app).get('/api/bots').set('Cookie', again)).status).toBe(200);
    expect(await ConsentModel.countDocuments()).toBe(2);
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
    await waitForAuditCount({ action: 'auth.google_login', actorUserId: before!._id }, 1);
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
    await waitForAuditCount({ action: 'auth.google_linked', actorUserId: user!._id }, 1);
  });

  it('ignores any redirect target smuggled into the callback', async () => {
    google.respondWith(PROFILE);
    const { cookie, state } = await start();
    const res = await callback(
      { code: 'auth-code', state, redirect: 'https://evil.example', next: '//evil.example' },
      cookie,
    );
    expect(res.headers['location']).toBe(
      'http://localhost:5173/account/add-password?from=register',
    );
  });
});

describe('GET /api/auth/google/callback - refusals', () => {
  it('does not link into an unverified password account - it replaces it (pre-registration takeover)', async () => {
    // Attacker registers first with the victim's email and their own password
    // (which also signs the attacker in - that is the one session that may exist).
    const registered = await request(app).post('/api/auth/register').send({
      email: PROFILE.email,
      password: 'attackers-password-123',
      displayName: 'Attacker',
      legal: ACCEPTED_LEGAL,
    });
    const attackerId = (registered.body as { user: { id: string } }).user.id;
    const attackerCookie = (registered.headers['set-cookie'] as unknown as string[])
      .map((c) => c.split(';')[0]!)
      .join('; ');

    // The victim signs in with Google: Google vouches for the inbox, which the attacker never proved.
    const res = await signIn();

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe(
      'http://localhost:5173/account/add-password?from=register',
    );
    // The attacker's account is gone, and what the victim has is a NEW account: Google's, with no password
    // and none of the attacker's name.
    expect(await UserModel.findById(attackerId)).toBeNull();
    const user = await UserModel.findOne({ email: PROFILE.email }).select('+passwordHash');
    expect(user?._id.toString()).not.toBe(attackerId);
    expect(user).toMatchObject({ googleId: PROFILE.subject, emailVerified: true });
    expect(user?.passwordHash).toBeUndefined();
    expect(user?.displayName).not.toBe('Attacker');
    // Neither the attacker's password nor their session reaches it.
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: PROFILE.email, password: 'attackers-password-123' });
    expect(login.status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Cookie', attackerCookie)).status).toBe(401);
    expect(await RefreshSessionModel.countDocuments({ userId: attackerId })).toBe(0);
    await waitForAuditEntry({
      action: 'account.address_released',
      actorUserId: new Types.ObjectId(attackerId),
    });
  });

  it.each([
    ['an admin', { role: 'admin' }, 'link_required'],
    ['a suspended account', { status: 'suspended' }, 'account_suspended'],
    ['an account being deleted', { status: 'closing' }, 'account_suspended'],
  ] as const)('does not replace an unverified account that is %s', async (_name, set, reason) => {
    const user = await UserModel.create({
      email: PROFILE.email,
      displayName: 'Holder',
      passwordHash: await hashPassword('some password 123456'),
      emailVerified: false,
      ...set,
    });

    expectFailure(await signIn(), reason);

    const after = await UserModel.findById(user._id);
    expect(after).not.toBeNull();
    expect(after?.googleId).toBeUndefined();
    expect(await UserModel.countDocuments()).toBe(1);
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

describe('GET /api/auth/google/callback - an address held for an email-change undo', () => {
  const hold = (overrides: Record<string, unknown> = {}) =>
    EmailChangeUndoTokenModel.create({
      userId: new Types.ObjectId(),
      tokenHash: 'e'.repeat(64),
      restoreEmail: PROFILE.email,
      hadGoogle: false,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      ...overrides,
    });

  it('does not make a brand-new account for it, and says why', async () => {
    await hold();
    // This refusal has no account to name, so the entry is told apart by its time: taken once the
    // hold exists, it comes after everything the test before this one did.
    const since = new Date();

    const res = await signIn();

    expectFailure(res, 'address_held');
    expect(await UserModel.countDocuments()).toBe(0);
    await waitForAuditCount(
      {
        action: 'auth.google_login',
        outcome: 'failure',
        'metadata.reason': 'address_held',
        createdAt: { $gte: since },
      },
      1,
    );
  });

  it('makes the account again once the link has expired', async () => {
    await hold({ expiresAt: new Date(Date.now() - 1000) });

    const res = await signIn();

    expect(res.status).toBe(302);
    expect(await UserModel.countDocuments({ email: PROFILE.email })).toBe(1);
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
      legal: ACCEPTED_LEGAL,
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

describe('GET /api/auth/google/callback for an account with two-factor on', () => {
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

  it('ends nothing the browser holds while the code is still owed', async () => {
    const earlier = await request(app).post('/api/auth/register').send({
      email: 'earlier@example.com',
      password: 'correct horse battery staple',
      displayName: 'Earlier',
      legal: ACCEPTED_LEGAL,
    });
    const held = Object.values(cookiesOf(earlier))
      .map((c) => c.split(';')[0]!)
      .join('; ');
    const user = await UserModel.create({
      email: PROFILE.email,
      displayName: 'Shalom',
      googleId: PROFILE.subject,
      emailVerified: true,
    });
    await enableTwoFactorFor(user._id, env);

    google.respondWith(PROFILE);
    const { cookie, state } = await start();
    const res = await callback({ code: 'auth-code', state }, `${cookie}; ${held}`);

    expectChallengeNotSession(res);
    expect((await request(app).get('/api/auth/me').set('Cookie', held)).status).toBe(200);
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

// ---------------------------------------------------------------------------------------------
// Adding a password to an account that signs in with Google only (docs/account.md)
// ---------------------------------------------------------------------------------------------

/** The session a browser would keep from this answer (the grant cookie is a separate matter). */
const cookieHeaderOf = (res: request.Response): string =>
  Object.entries(cookiesOf(res))
    .filter(([name, cookie]) => name !== 'pg' && valueOf(cookie) !== '')
    .map(([, cookie]) => cookie.split(';')[0]!)
    .join('; ');

const ADD_PASSWORD_PAGE = 'http://localhost:5173/account/add-password';

describe('a brand-new Google account is offered a password', () => {
  it('gets a grant in a locked-down cookie, and only its hash is stored', async () => {
    const res = await signIn();

    const raw = cookiesOf(res)['pg']!;
    expect(raw).toMatch(/HttpOnly/);
    expect(raw).toMatch(/SameSite=Lax/);
    expect(raw).toMatch(/Path=\/api\/account\/password/);
    expect(raw).toMatch(/Max-Age=600/);

    const user = (await UserModel.findOne({ googleId: PROFILE.subject }))!;
    const grant = (await AddPasswordGrantModel.findOne({ userId: user._id }))!;
    expect(grant.sessionVersion).toBe(user.sessionVersion);
    expect(grant.usedAt).toBeUndefined();
    expect(grant.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(grant.tokenHash).not.toBe(valueOf(raw));
    expect((await findAddPasswordGrant(valueOf(raw)))?._id.toString()).toBe(grant._id.toString());
    await waitForAuditCount({ action: 'auth.add_password_grant', actorUserId: user._id }, 1);
  });

  it('is signed in all the same when the grant cannot be stored', async () => {
    vi.spyOn(AddPasswordGrantModel, 'create').mockRejectedValueOnce(new Error('db down') as never);

    const res = await signIn();

    expect(res.headers['location']).toBe('http://localhost:5173/');
    expect(cookiesOf(res)['pg']).toBeUndefined();
    expect(valueOf(cookiesOf(res)['at']).length).toBeGreaterThan(20);
    expect(await UserModel.countDocuments({ googleId: PROFILE.subject })).toBe(1);
  });

  it('is not offered again when it comes back', async () => {
    await signIn();
    const again = await signIn();

    expect(again.headers['location']).toBe('http://localhost:5173/');
    expect(cookiesOf(again)['pg']).toBeUndefined();
    expect(await AddPasswordGrantModel.countDocuments()).toBe(1);
  });

  it('does not offer a password to an account that linked Google to its own', async () => {
    await UserModel.create({
      email: PROFILE.email,
      displayName: 'Existing',
      passwordHash: await hashPassword('correct horse battery staple'),
      emailVerified: true,
    });

    const res = await signIn();

    expect(res.headers['location']).toBe('http://localhost:5173/');
    expect(cookiesOf(res)['pg']).toBeUndefined();
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });
});

/** A password account with a verified address: the kind a Google sign-in links on its own. */
const makeVerifiedPasswordAccount = async () =>
  UserModel.create({
    email: PROFILE.email,
    displayName: 'Existing',
    passwordHash: await hashPassword('correct horse battery staple'),
    emailVerified: true,
  });

/** Both callbacks read the account by its address before either of them goes on to link it. */
const holdUntilBothHaveReadTheAccount = (): void => {
  const bothHaveRead = gate(2);
  interceptUserLookups((field, perform) =>
    field === 'email'
      ? perform().then(async (row) => {
          await bothHaveRead();
          return row;
        })
      : undefined,
  );
};

/**
 * Both callbacks find no account by Google id; the second lookup by email only runs once the other
 * callback has given an account this Google id (by making it, or by linking it).
 */
const holdTheSecondEmailLookupUntilLinked = (): void => {
  const bothFoundNoAccount = gate(2);
  let emailLookups = 0;
  interceptUserLookups((field, perform) => {
    if (field === 'googleId') {
      return perform().then(async (row) => {
        await bothFoundNoAccount();
        return row;
      });
    }
    if (field === 'email') {
      emailLookups += 1;
      if (emailLookups === 2) {
        return vi
          .waitFor(
            async () => {
              expect(await UserModel.countDocuments({ googleId: PROFILE.subject })).toBe(1);
            },
            { timeout: 4_000 },
          )
          .then(perform);
      }
    }
    return undefined;
  });
};

describe('two callbacks of the same Google account at once', () => {
  // These force the order that made the second callback refuse the person it was meant to let in:
  // it looked the account up AFTER the other one had made (or linked) it, and found it "taken".
  // Audit entries are counted per account: a write of the test before can land after the cleanup.

  it('lets the second registration sign in to the account the first one made', async () => {
    google.respondWith(PROFILE);
    const [a, b] = await Promise.all([start(), start()]);
    holdTheSecondEmailLookupUntilLinked();

    const results = await Promise.all([
      callback({ code: 'auth-code', state: a.state }, a.cookie),
      callback({ code: 'auth-code', state: b.state }, b.cookie),
    ]);

    const places = results.map((r) => r.headers['location']).sort();
    expect(places).toEqual([
      'http://localhost:5173/',
      'http://localhost:5173/account/add-password?from=register',
    ]);
    expect(await UserModel.countDocuments()).toBe(1);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(1);
    const user = (await UserModel.findOne({ googleId: PROFILE.subject }))!;
    await waitForAuditCount({ action: 'auth.google_register', actorUserId: user._id }, 1);
    await waitForAuditCount({ action: 'auth.google_login', actorUserId: user._id }, 1);
    expect(await AuditLogModel.countDocuments({ actorUserId: user._id, outcome: 'failure' })).toBe(
      0,
    );
  });

  it('lets the second one sign in when the first one has just linked the password account', async () => {
    const user = await makeVerifiedPasswordAccount();
    google.respondWith(PROFILE);
    const [a, b] = await Promise.all([start(), start()]);
    holdUntilBothHaveReadTheAccount();

    const results = await Promise.all([
      callback({ code: 'auth-code', state: a.state }, a.cookie),
      callback({ code: 'auth-code', state: b.state }, b.cookie),
    ]);

    expect(results.map((r) => r.headers['location'])).toEqual([
      'http://localhost:5173/',
      'http://localhost:5173/',
    ]);
    expect(await UserModel.countDocuments()).toBe(1);
    expect((await UserModel.findById(user._id))?.googleId).toBe(PROFILE.subject);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(2);
    await waitForAuditCount({ action: 'auth.google_linked', actorUserId: user._id }, 1);
    await waitForAuditCount({ action: 'auth.google_login', actorUserId: user._id }, 1);
    expect(await AuditLogModel.countDocuments({ actorUserId: user._id, outcome: 'failure' })).toBe(
      0,
    );
  });

  it('lets the second one sign in when it reads the account only after the first one linked it', async () => {
    const user = await makeVerifiedPasswordAccount();
    google.respondWith(PROFILE);
    const [a, b] = await Promise.all([start(), start()]);
    holdTheSecondEmailLookupUntilLinked();

    const results = await Promise.all([
      callback({ code: 'auth-code', state: a.state }, a.cookie),
      callback({ code: 'auth-code', state: b.state }, b.cookie),
    ]);

    expect(results.map((r) => r.headers['location'])).toEqual([
      'http://localhost:5173/',
      'http://localhost:5173/',
    ]);
    expect(await UserModel.countDocuments()).toBe(1);
    expect((await UserModel.findById(user._id))?.googleId).toBe(PROFILE.subject);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(2);
    await waitForAuditCount({ action: 'auth.google_linked', actorUserId: user._id }, 1);
    await waitForAuditCount({ action: 'auth.google_login', actorUserId: user._id }, 1);
  });

  it('lets the second registration sign in when both tried to make the account', async () => {
    google.respondWith(PROFILE);
    const [a, b] = await Promise.all([start(), start()]);
    // Neither finds an account by its address, so both go on to make one: the unique index refuses
    // the second, which must then find the account the first one made.
    holdUntilBothHaveReadTheAccount();

    const results = await Promise.all([
      callback({ code: 'auth-code', state: a.state }, a.cookie),
      callback({ code: 'auth-code', state: b.state }, b.cookie),
    ]);

    const places = results.map((r) => r.headers['location']).sort();
    expect(places).toEqual([
      'http://localhost:5173/',
      'http://localhost:5173/account/add-password?from=register',
    ]);
    expect(await UserModel.countDocuments()).toBe(1);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(1);
    const user = (await UserModel.findOne({ googleId: PROFILE.subject }))!;
    await waitForAuditCount({ action: 'auth.google_register', actorUserId: user._id }, 1);
    await waitForAuditCount({ action: 'auth.google_login', actorUserId: user._id }, 1);
  });

  it('still owes the code to both, when the account has two-factor on', async () => {
    const user = await makeVerifiedPasswordAccount();
    await enableTwoFactorFor(user._id, env);
    google.respondWith(PROFILE);
    const [a, b] = await Promise.all([start(), start()]);
    holdUntilBothHaveReadTheAccount();

    const results = await Promise.all([
      callback({ code: 'auth-code', state: a.state }, a.cookie),
      callback({ code: 'auth-code', state: b.state }, b.cookie),
    ]);

    // The one that lost the link goes through the same door as the one that made it.
    for (const res of results) expectChallengeNotSession(res);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(0);
    const after = (await UserModel.findById(user._id))!;
    expect(after.googleId).toBe(PROFILE.subject);
    expect(after.lastLoginAt).toBeUndefined();
  });

  it('still links the account to one Google account only, when two different ones arrive', async () => {
    const user = await makeVerifiedPasswordAccount();
    const other: GoogleProfile = { ...PROFILE, subject: '999999999999999999999' };
    google.respondByCode({ 'code-first': PROFILE, 'code-other': other });
    const [a, b] = await Promise.all([start(), start()]);
    holdUntilBothHaveReadTheAccount();

    const results = await Promise.all([
      callback({ code: 'code-first', state: a.state }, a.cookie),
      callback({ code: 'code-other', state: b.state }, b.cookie),
    ]);

    // One of them wins the link; the other is turned away exactly as if it had come a moment later.
    const winner = results.findIndex((r) => r.headers['location'] === 'http://localhost:5173/');
    expect(winner).not.toBe(-1);
    expectFailure(results[1 - winner]!, 'link_required');
    expect(await UserModel.countDocuments()).toBe(1);
    expect((await UserModel.findById(user._id))?.googleId).toBe([PROFILE, other][winner]!.subject);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(1);
    await waitForAuditCount({ action: 'auth.google_linked', actorUserId: user._id }, 1);
    await waitForAuditCount(
      {
        action: 'auth.google_login',
        outcome: 'failure',
        'metadata.reason': 'link_required',
        actorUserId: user._id,
      },
      1,
    );
  });
});

describe('an account that changes between being read and being linked', () => {
  // The link is written only on the account as it was read; anything else goes back to a fresh read.
  // Each change lands right after the callback has read the account by its address.
  const changeAfterTheRead = (change: () => Promise<unknown>): void => {
    let changed = false;
    interceptUserLookups((field, perform) => {
      if (field !== 'email' || changed) return undefined;
      changed = true;
      return perform().then(async (row) => {
        await change();
        return row;
      });
    });
  };
  const linkOf = async (id: Types.ObjectId) => (await UserModel.findById(id))?.googleId;

  it('makes a new account instead, when the address has moved off it', async () => {
    const user = await makeVerifiedPasswordAccount();
    changeAfterTheRead(() =>
      UserModel.updateOne({ _id: user._id }, { $set: { email: 'elsewhere@example.com' } }),
    );

    const res = await signIn();

    expect(res.headers['location']).toBe(
      'http://localhost:5173/account/add-password?from=register',
    );
    expect(await linkOf(user._id)).toBeUndefined();
    expect(await UserModel.countDocuments({ googleId: PROFILE.subject })).toBe(1);
  });

  it('refuses, and links nothing, when the account was suspended', async () => {
    const user = await makeVerifiedPasswordAccount();
    changeAfterTheRead(() =>
      UserModel.updateOne({ _id: user._id }, { $set: { status: 'suspended' } }),
    );

    expectFailure(await signIn(), 'account_suspended');
    expect(await linkOf(user._id)).toBeUndefined();
  });

  it('replaces, and does not link into, an account that turns out not to be verified', async () => {
    const user = await makeVerifiedPasswordAccount();
    changeAfterTheRead(() =>
      UserModel.updateOne({ _id: user._id }, { $set: { emailVerified: false } }),
    );

    const res = await signIn();

    expect(res.status).toBe(302);
    expect(await UserModel.findById(user._id)).toBeNull();
    expect(await UserModel.countDocuments({ googleId: PROFILE.subject })).toBe(1);
  });

  it('owes the code, not a session, when two-factor was turned on meanwhile', async () => {
    const user = await makeVerifiedPasswordAccount();
    changeAfterTheRead(async () => {
      await enableTwoFactorFor(user._id, env);
      // Turning it on ends every session: the version moves.
      await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
    });

    expectChallengeNotSession(await signIn());
    expect(await linkOf(user._id)).toBe(PROFILE.subject);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(0);
    expect((await UserModel.findById(user._id))!.lastLoginAt).toBeUndefined();
  });
});

describe('two registrations of the same Google account at once', () => {
  it('make one account, and offer its password once', async () => {
    google.respondWith(PROFILE);
    const [a, b] = await Promise.all([start(), start()]);

    const results = await Promise.all([
      callback({ code: 'auth-code', state: a.state }, a.cookie),
      callback({ code: 'auth-code', state: b.state }, b.cookie),
    ]);

    expect(await UserModel.countDocuments({ googleId: PROFILE.subject })).toBe(1);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(1);
    const places = results.map((r) => r.headers['location']).sort();
    expect(places).toEqual([
      'http://localhost:5173/',
      'http://localhost:5173/account/add-password?from=register',
    ]);
  });
});

describe('GET /api/auth/google/add-password', () => {
  /** A Google-only account, signed in, with no grant yet - the state of one that skipped the offer. */
  const signedInWithoutPassword = async () => {
    const res = await signIn();
    await AddPasswordGrantModel.deleteMany({});
    return {
      cookies: cookieHeaderOf(res),
      user: (await UserModel.findOne({ googleId: PROFILE.subject }))!,
    };
  };

  it('sends a signed-out visitor to the sign-in page, not to Google', async () => {
    const res = await request(app).get('/api/auth/google/add-password');

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('http://localhost:5173/login');
    expect(cookiesOf(res)[HANDSHAKE_COOKIE]).toBeUndefined();
    expect(google.started).toHaveLength(0);
  });

  it('sends an account suspended meanwhile to the sign-in page too, not a JSON body', async () => {
    const { cookies, user } = await signedInWithoutPassword();
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
    const trips = google.started.length;

    const res = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe('http://localhost:5173/login');
    expect(cookiesOf(res)[HANDSHAKE_COOKIE]).toBeUndefined();
    expect(google.started).toHaveLength(trips);
  });

  it('does not hide a failure of its own behind the sign-in page', async () => {
    const { cookies } = await signedInWithoutPassword();
    vi.spyOn(UserModel, 'findById').mockRejectedValueOnce(new Error('database down') as never);

    const res = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);

    expect(res.status).toBe(500);
    expect(res.headers['location']).toBeUndefined();
    expect(cookiesOf(res)[HANDSHAKE_COOKIE]).toBeUndefined();
  });

  it('seals the signed-in account into the handshake and sends the browser to Google', async () => {
    const { cookies, user } = await signedInWithoutPassword();

    const res = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);

    expect(res.status).toBe(302);
    expect(res.headers['location']).toMatch(/^https:\/\/accounts\.google\.com\//);
    expect(res.headers['cache-control']).toBe('no-store');
    const handshake = await sealer.open(valueOf(cookiesOf(res)[HANDSHAKE_COOKIE]));
    expect(handshake?.addPasswordFor).toBe(user._id.toString());
    expect(google.started.at(-1)?.state).toBe(handshake?.state);
  });

  it('is a different handshake from the ordinary sign-in one', async () => {
    const { cookie } = await start();
    expect((await sealer.open(valueOf(cookie)))?.addPasswordFor).toBeUndefined();
  });

  it('only exists as a GET', async () => {
    expect((await request(app).post('/api/auth/google/add-password')).status).toBe(404);
  });
});

describe('GET /api/auth/google/callback - proving Google again to add a password', () => {
  const signedInWithoutPassword = async () => {
    const res = await signIn();
    await AddPasswordGrantModel.deleteMany({});
    return {
      cookies: cookieHeaderOf(res),
      user: (await UserModel.findOne({ googleId: PROFILE.subject }))!,
    };
  };

  /** The round trip: start while signed in, then come back from Google with the scripted profile. */
  const roundTrip = async (
    cookies: string,
    profile: GoogleProfile = PROFILE,
    query: Record<string, string> = {},
    whileAtGoogle: () => Promise<unknown> = async () => undefined,
  ) => {
    const started = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);
    const handshakeCookie = cookiesOf(started)[HANDSHAKE_COOKIE]!.split(';')[0]!;
    const state = new URL(started.headers['location']!).searchParams.get('state')!;
    await whileAtGoogle();
    google.respondWith(profile);
    return callback({ code: 'auth-code', state, ...query }, `${handshakeCookie}; ${cookies}`);
  };

  /** Nobody is signed out, and no session of any kind is started. */
  const expectNoSessionTouched = (res: request.Response) => {
    expect(cookiesOf(res)['at']).toBeUndefined();
    expect(cookiesOf(res)['rt']).toBeUndefined();
    expect(valueOf(cookiesOf(res)[HANDSHAKE_COOKIE])).toBe('');
    expect(cookiesOf(res)['pg']).toBeUndefined();
  };

  it('does not end the sign-in it started from: adding a password is not signing in', async () => {
    const { cookies } = await signedInWithoutPassword();
    const me = () => request(app).get('/api/auth/me').set('Cookie', cookies);
    expect((await me()).status).toBe(200);

    const res = await roundTrip(cookies);

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?from=account`);
    expect((await me()).status).toBe(200);
    expect(await RefreshSessionModel.countDocuments({ revokedAt: { $exists: true } })).toBe(0);
  });

  it('issues the grant for the account that started it, and starts no session', async () => {
    const { cookies, user } = await signedInWithoutPassword();
    const sessionsBefore = await RefreshSessionModel.countDocuments({ userId: user._id });

    const res = await roundTrip(cookies);

    expect(res.status).toBe(302);
    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?from=account`);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(cookiesOf(res)['at']).toBeUndefined();
    expect(cookiesOf(res)['rt']).toBeUndefined();
    expect(valueOf(cookiesOf(res)[HANDSHAKE_COOKIE])).toBe('');
    expect(cookiesOf(res)['pg']).toMatch(/Path=\/api\/account\/password/);

    const grant = (await findAddPasswordGrant(valueOf(cookiesOf(res)['pg'])))!;
    expect(grant.userId.toString()).toBe(user._id.toString());
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(sessionsBefore);
    await waitForAuditEntry({
      action: 'auth.add_password_grant',
      outcome: { $ne: 'failure' },
      'metadata.via': 'google_again',
    });
  });

  it('refuses a Google account other than the one linked, and leaves the person signed in', async () => {
    const { cookies, user } = await signedInWithoutPassword();

    const res = await roundTrip(cookies, { ...PROFILE, subject: '999999999999999999999' });

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=wrong_account`);
    expectNoSessionTouched(res);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
    await waitForAuditEntry({
      action: 'auth.add_password_grant',
      outcome: 'failure',
      actorUserId: user._id,
      'metadata.reason': 'wrong_account',
    });
  });

  it('refuses an account that has a password by now', async () => {
    const { cookies, user } = await signedInWithoutPassword();
    const passwordHash = await hashPassword('correct horse battery staple');

    const res = await roundTrip(cookies, PROFILE, {}, () =>
      UserModel.updateOne({ _id: user._id }, { $set: { passwordHash } }),
    );

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=password_already_set`);
    expectNoSessionTouched(res);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('refuses a suspended account', async () => {
    const { cookies, user } = await signedInWithoutPassword();

    const res = await roundTrip(cookies, PROFILE, {}, () =>
      UserModel.updateOne({ _id: user._id }, { $set: { status: 'suspended' } }),
    );

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=account_suspended`);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('refuses an email Google does not vouch for', async () => {
    const { cookies } = await signedInWithoutPassword();

    const res = await roundTrip(cookies, { ...PROFILE, emailVerified: false });

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=email_unverified`);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('comes back to the same page when the person declines at Google', async () => {
    const { cookies } = await signedInWithoutPassword();
    const started = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);
    const handshakeCookie = cookiesOf(started)[HANDSHAKE_COOKIE]!.split(';')[0]!;

    const res = await callback({ error: 'access_denied' }, handshakeCookie);

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=cancelled`);
    expectNoSessionTouched(res);
  });

  it('refuses a state that is not the one it started with', async () => {
    const { cookies } = await signedInWithoutPassword();
    const started = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);
    const handshakeCookie = cookiesOf(started)[HANDSHAKE_COOKIE]!.split(';')[0]!;

    google.respondWith(PROFILE);
    const res = await callback({ code: 'auth-code', state: 'x'.repeat(43) }, handshakeCookie);

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=invalid_state`);
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('comes back to the same page when Google fails', async () => {
    const { cookies } = await signedInWithoutPassword();
    const started = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);
    const handshakeCookie = cookiesOf(started)[HANDSHAKE_COOKIE]!.split(';')[0]!;
    const state = new URL(started.headers['location']!).searchParams.get('state')!;
    google.failWith(new GoogleAuthError('id_token_invalid'));

    const res = await callback({ code: 'auth-code', state }, `${handshakeCookie}; ${cookies}`);

    expect(res.headers['location']).toBe(`${ADD_PASSWORD_PAGE}?error=google_failed`);
    expectNoSessionTouched(res);
  });

  it('cannot tell whose trip it was without its handshake: an expired or missing one ends the session', async () => {
    const { cookies } = await signedInWithoutPassword();
    google.respondWith(PROFILE);

    // The handshake cookie did not come back (it ran out after ten minutes, or was lost).
    const res = await callback({ code: 'auth-code', state: 'x'.repeat(43) }, cookies);

    expectFailure(res, 'invalid_state');
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('is not a way to sign in: the handshake of an ordinary sign-in never yields a grant', async () => {
    const { cookies } = await signedInWithoutPassword();
    google.respondWith(PROFILE);
    const { cookie, state } = await start();

    const res = await callback({ code: 'auth-code', state }, `${cookie}; ${cookies}`);

    expect(res.headers['location']).toBe('http://localhost:5173/');
    expect(cookiesOf(res)['pg']).toBeUndefined();
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('treats a handshake with a malformed account id as no handshake at all', async () => {
    const { cookies } = await signedInWithoutPassword();
    const started = await request(app).get('/api/auth/google/add-password').set('Cookie', cookies);
    const state = new URL(started.headers['location']!).searchParams.get('state')!;
    const forged = await sealer.seal({
      state,
      nonce: 'n'.repeat(43),
      codeVerifier: 'v'.repeat(43),
      addPasswordFor: 'not-an-object-id',
    });
    google.respondWith(PROFILE);

    const res = await callback({ code: 'auth-code', state }, `${HANDSHAKE_COOKIE}=${forged}`);

    expectFailure(res, 'invalid_state');
    expect(await AddPasswordGrantModel.countDocuments()).toBe(0);
  });

  it('end to end: the grant it issues is what lets the password in', async () => {
    const { cookies, user } = await signedInWithoutPassword();
    const res = await roundTrip(cookies);
    const grantCookie = cookiesOf(res)['pg']!.split(';')[0]!;

    const added = await request(app)
      .post('/api/account/password/add')
      .set('Cookie', `${cookies}; ${grantCookie}`)
      .send({ newPassword: 'a long enough password 42' });

    expect(added.status).toBe(200);
    const after = (await UserModel.findById(user._id).select('+passwordHash'))!;
    expect(typeof after.passwordHash).toBe('string');
    expect(after.sessionVersion).toBe(user.sessionVersion + 1);

    // And the new password signs in at the front door.
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: PROFILE.email, password: 'a long enough password 42' });
    expect(login.status).toBe(200);
  });
});
