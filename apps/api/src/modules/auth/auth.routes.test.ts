import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../app.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  lockAccountBeforeNextClaim,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { RefreshSessionModel } from './session/refresh-session.model.js';
import { LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from './auth.service.js';

useMemoryMongo();

afterEach(() => {
  vi.restoreAllMocks();
});

const env = createTestEnv();
const app = createApp({ env, logger: createTestLogger(env), isDatabaseConnected: () => true });

const VALID = {
  email: 'shalom@example.com',
  password: 'correct horse battery staple',
  displayName: 'Shalom',
  legal: ACCEPTED_LEGAL,
};

const register = (body: Record<string, unknown> = VALID) =>
  request(app).post('/api/auth/register').send(body);
const login = (body: Record<string, unknown>) => request(app).post('/api/auth/login').send(body);

/** Pull the Set-Cookie header into a map of name -> full cookie string. */
const cookiesOf = (res: request.Response): Record<string, string> => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return Object.fromEntries(list.map((c) => [c.split('=')[0]!, c]));
};

/** The `Cookie` request header a browser would send back. */
const cookieHeader = (res: request.Response): string =>
  Object.values(cookiesOf(res))
    .map((c) => c.split(';')[0]!)
    .join('; ');

describe('POST /api/auth/register', () => {
  it('creates the account, signs the user in, and never returns the hash', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({
      email: VALID.email,
      displayName: VALID.displayName,
      role: 'user',
      status: 'active',
      emailVerified: false,
    });
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('argon2');

    const cookies = cookiesOf(res);
    expect(cookies['at']).toMatch(/HttpOnly/);
    expect(cookies['rt']).toMatch(/HttpOnly/);
    expect(cookies['at']).toMatch(/SameSite=Lax/);
    expect(cookies['rt']).toMatch(/Path=\/api\/auth/);
  });

  it('stores the email lowercased and trimmed', async () => {
    await register({ ...VALID, email: '  Shalom@Example.COM ' });
    const user = await UserModel.findOne({ email: 'shalom@example.com' });
    expect(user).not.toBeNull();
  });

  it('rejects a duplicate email, regardless of case', async () => {
    await register();
    // A verified address is its owner's for good (an unverified one can be claimed: address-claim.routes.test.ts).
    await UserModel.updateOne({ email: 'shalom@example.com' }, { $set: { emailVerified: true } });
    const res = await register({ ...VALID, email: 'SHALOM@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('answers EMAIL_TAKEN, not a 500, when the address is taken between the look and the write', async () => {
    await register();
    // The look says "free" although it is not: another registration (or a correction of an unverified
    // account) took the address a moment ago. The unique index has the last word.
    const exists = vi.spyOn(UserModel, 'exists').mockResolvedValueOnce(null as never);
    try {
      const res = await register({ ...VALID, displayName: 'Someone else' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_TAKEN');
    } finally {
      exists.mockRestore();
    }
    expect(await UserModel.countDocuments({ email: 'shalom@example.com' })).toBe(1);
    await waitForAuditEntry({
      action: 'auth.register',
      outcome: 'failure',
      'metadata.reason': 'email_taken_meanwhile',
    });
  });

  it('rejects a weak password with a useful message', async () => {
    const res = await register({ ...VALID, password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([expect.objectContaining({ path: 'password' })]);
  });

  it('rejects a password that contains the email', async () => {
    const res = await register({ ...VALID, password: 'shalom-is-my-password' });
    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('password');
  });

  it('rejects an invalid email and a missing display name', async () => {
    expect((await register({ ...VALID, email: 'nope' })).status).toBe(400);
    const { displayName: _omit, ...noName } = VALID;
    expect((await register(noName)).status).toBe(400);
  });

  it('rejects unexpected fields so nobody can self-assign a role', async () => {
    const res = await register({ ...VALID, role: 'admin' });
    expect(res.status).toBe(400);
    expect(await UserModel.countDocuments()).toBe(0);
  });

  it('rejects a non-JSON body (CSRF posture)', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .type('form')
      .send('email=a@b.com&password=correct+horse+battery&displayName=x');
    expect(res.status).toBe(415);
  });
});

describe('POST /api/auth/login', () => {
  it('signs in with the right password', async () => {
    await register();
    const res = await login({ email: VALID.email, password: VALID.password });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(VALID.email);
    expect(cookiesOf(res)['at']).toBeDefined();
    expect(cookiesOf(res)['rt']).toBeDefined();
  });

  it('is case-insensitive on the email', async () => {
    await register();
    const res = await login({ email: 'SHALOM@EXAMPLE.COM', password: VALID.password });
    expect(res.status).toBe(200);
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await register();
    const wrongPassword = await login({ email: VALID.email, password: 'wrong password here' });
    const unknownEmail = await login({
      email: 'nobody@example.com',
      password: 'wrong password here',
    });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(cookiesOf(wrongPassword)['at']).toBeUndefined();
  });

  it(`locks the account after ${MAX_FAILED_LOGINS} failures, even for the right password`, async () => {
    await register();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      expect((await login({ email: VALID.email, password: 'wrong password here' })).status).toBe(
        401,
      );
    }

    const locked = await login({ email: VALID.email, password: VALID.password });
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it(
    `checks only ${MAX_FAILED_LOGINS} of the guesses that all arrive at the same moment`,
    { timeout: 20_000 },
    async () => {
      const userId = (await register()).body.user.id as string;

      const results = await Promise.all(
        Array.from({ length: 20 }, (_unused, i) =>
          login({ email: VALID.email, password: `parallel guess number ${String(i)}` }),
        ),
      );

      // The attempt is claimed before the password is looked at: the rest never get that far.
      const statuses = results.map((res) => res.status);
      expect(statuses.filter((s) => s === 401)).toHaveLength(MAX_FAILED_LOGINS);
      expect(statuses.filter((s) => s === 429)).toHaveLength(20 - MAX_FAILED_LOGINS);
      const user = await UserModel.findOne({ email: VALID.email }).select(
        '+failedLoginCount +lockedUntil',
      );
      expect(user?.failedLoginCount).toBe(MAX_FAILED_LOGINS);
      expect(user?.lockedUntil).toBeInstanceOf(Date);
      await waitForAuditCount(
        { action: 'auth.login', 'metadata.reason': 'wrong_password', actorUserId: userId },
        MAX_FAILED_LOGINS,
      );
    },
  );

  it('refuses even the right password when the account was locked after the request read it', async () => {
    const userId = (await register()).body.user.id as string;
    // Guesses in flight lock the account between this request's read and its claim.
    lockAccountBeforeNextClaim(VALID.email);

    const res = await login({ email: VALID.email, password: VALID.password });

    // The claim comes first: a right password that loses it is never checked, so it signs nobody in.
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(cookiesOf(res)['at']).toBeUndefined();
    expect(cookiesOf(res)['rt']).toBeUndefined();
    const user = await UserModel.findOne({ email: VALID.email }).select('+failedLoginCount');
    expect(user?.failedLoginCount).toBe(0);
    await waitForAuditCount(
      { action: 'auth.login', 'metadata.reason': 'locked', actorUserId: userId },
      1,
    );
  });

  it('signs in on the last attempt before the limit, and the account is not left locked', async () => {
    await register();
    await UserModel.updateOne(
      { email: VALID.email },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS - 1 } },
    );

    const res = await login({ email: VALID.email, password: VALID.password });

    expect(res.status).toBe(200);
    const user = await UserModel.findOne({ email: VALID.email }).select(
      '+failedLoginCount +lockedUntil',
    );
    expect(user?.failedLoginCount).toBe(0);
    expect(user?.lockedUntil).toBeUndefined();
    expect((await login({ email: VALID.email, password: VALID.password })).status).toBe(200);
  });

  it(`locks again on the first wrong guess after a lock has run out`, async () => {
    await register();
    await UserModel.updateOne(
      { email: VALID.email },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS, lockedUntil: new Date(Date.now() - 1000) } },
    );

    expect((await login({ email: VALID.email, password: 'wrong password here' })).status).toBe(401);

    const locked = await login({ email: VALID.email, password: VALID.password });
    expect(locked.status).toBe(429);
  });

  it(`unlocks after ${LOCKOUT_MINUTES} minutes`, async () => {
    await register();
    await UserModel.updateOne(
      { email: VALID.email },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS, lockedUntil: new Date(Date.now() - 1000) } },
    );
    const res = await login({ email: VALID.email, password: VALID.password });
    expect(res.status).toBe(200);
  });

  it('resets the failure counter after a successful login', async () => {
    await register();
    await login({ email: VALID.email, password: 'wrong password here' });
    await login({ email: VALID.email, password: 'wrong password here' });
    await login({ email: VALID.email, password: VALID.password });

    const user = await UserModel.findOne({ email: VALID.email }).select('+failedLoginCount');
    expect(user?.failedLoginCount).toBe(0);

    // Two more failures must not lock: the earlier ones were forgiven.
    await login({ email: VALID.email, password: 'wrong password here' });
    await login({ email: VALID.email, password: 'wrong password here' });
    expect((await login({ email: VALID.email, password: VALID.password })).status).toBe(200);
  });

  it('refuses a suspended account with the right password', async () => {
    await register();
    await UserModel.updateOne({ email: VALID.email }, { $set: { status: 'suspended' } });
    const res = await login({ email: VALID.email, password: VALID.password });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('forgives the guesses of a suspended account that proves its password, and lifts the lock the attempt set', async () => {
    await register();
    // One guess short of the limit: the claim of this attempt reaches it, and locks.
    await UserModel.updateOne(
      { email: VALID.email },
      { $set: { status: 'suspended', failedLoginCount: MAX_FAILED_LOGINS - 1 } },
    );

    const res = await login({ email: VALID.email, password: VALID.password });

    expect(res.status).toBe(403);
    const user = await UserModel.findOne({ email: VALID.email }).select(
      '+failedLoginCount +lockedUntil',
    );
    expect(user?.failedLoginCount).toBe(0);
    expect(user?.lockedUntil).toBeUndefined();
  });

  it('records both failed and successful attempts in the audit log', async () => {
    const registered = await register();
    const userId = registered.body.user.id as string;
    await login({ email: VALID.email, password: 'wrong password here' });
    await login({ email: VALID.email, password: VALID.password });
    // Audit writes are fire-and-forget: wait for THIS account's entries - one written late by an
    // earlier test must not be mistaken for them.
    await waitForAuditCount({ action: 'auth.login', actorUserId: userId }, 2);

    const entries = await AuditLogModel.find({ action: 'auth.login', actorUserId: userId }).sort({
      createdAt: 1,
    });
    expect(entries.map((e) => e.outcome)).toEqual(['failure', 'success']);
    expect(JSON.stringify(entries)).not.toContain(VALID.password);
  });

  it('rejects an empty or missing password without hashing', async () => {
    expect((await login({ email: VALID.email, password: '' })).status).toBe(400);
    expect((await login({ email: VALID.email })).status).toBe(400);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the signed-in user', async () => {
    const signedIn = await register();
    const res = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(signedIn));

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(VALID.email);
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('rejects a request with no cookie', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects a tampered access cookie', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', 'at=not.a.real.token');
    expect(res.status).toBe(401);
  });

  it('cuts off a user the moment they are suspended', async () => {
    const signedIn = await register();
    await UserModel.updateOne({ email: VALID.email }, { $set: { status: 'suspended' } });
    // Same still-valid token - must now be refused.
    const res = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(signedIn));
    expect(res.status).toBe(403);
  });

  it('rejects a token for a user that no longer exists', async () => {
    const signedIn = await register();
    await UserModel.deleteMany({});
    const res = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(signedIn));
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/refresh', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const signedIn = await register();
    const before = cookiesOf(signedIn);

    const res = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));
    expect(res.status).toBe(200);

    const after = cookiesOf(res);
    expect(after['rt']).toBeDefined();
    expect(after['rt']).not.toBe(before['rt']);
    expect(after['at']).not.toBe(before['at']);

    // The new access cookie works.
    const me = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(res));
    expect(me.status).toBe(200);
  });

  it('refuses the old refresh token after rotation', async () => {
    const signedIn = await register();
    await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));

    const replay = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(signedIn));
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('revokes the whole family when a rotated token is replayed (theft detection)', async () => {
    const signedIn = await register();
    const userId = signedIn.body.user.id as string;
    // Legitimate rotation: the victim's browser now holds `rotated`.
    const rotated = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(signedIn));
    expect(rotated.status).toBe(200);

    // A thief replays the original token they stole earlier.
    const theft = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(signedIn));
    expect(theft.status).toBe(401);

    // The victim's still-fresh token is now dead too - everyone is logged out.
    const victim = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(rotated));
    expect(victim.status).toBe(401);

    const live = await RefreshSessionModel.countDocuments({ revokedAt: { $exists: false } });
    expect(live).toBe(0);
    // ...and the victim's access token with it: it does not run on for its last minutes.
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookieHeader(rotated))).status,
    ).toBe(401);

    // This account's entry only: the test before this one replays a token too, and its entry can
    // land after the collections were cleaned.
    await waitForAuditCount({ action: 'auth.refresh_reuse_detected', actorUserId: userId }, 1);
  });

  it('refuses an expired refresh token', async () => {
    const signedIn = await register();
    await RefreshSessionModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));
    expect(res.status).toBe(401);
  });

  it('refuses with no cookie and clears any stale cookies', async () => {
    const res = await request(app).post('/api/auth/refresh');
    expect(res.status).toBe(401);
    const cleared = cookiesOf(res);
    expect(cleared['at']).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(cleared['rt']).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('refuses to refresh a suspended user', async () => {
    const signedIn = await register();
    await UserModel.updateOne({ email: VALID.email }, { $set: { status: 'suspended' } });
    const res = await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(signedIn));
    expect(res.status).toBe(403);
  });
});

describe('POST /api/auth/logout', () => {
  it('revokes the session and clears cookies', async () => {
    const signedIn = await register();

    const res = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn));
    expect(res.status).toBe(204);
    expect(cookiesOf(res)['rt']).toMatch(/Expires=Thu, 01 Jan 1970/);

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(signedIn));
    expect(refresh.status).toBe(401);
  });

  it('is idempotent and safe without a session', async () => {
    expect((await request(app).post('/api/auth/logout')).status).toBe(204);
    const signedIn = await register();
    await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn));
    expect(
      (await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn))).status,
    ).toBe(204);
  });

  it('does not affect other sessions of the same user', async () => {
    await register();
    const laptop = await login({ email: VALID.email, password: VALID.password });
    const phone = await login({ email: VALID.email, password: VALID.password });

    await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(laptop));

    const phoneStillWorks = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(phone));
    expect(phoneStillWorks.status).toBe(200);
  });

  // Iron rule S9: nothing of the account is left on the device.
  it('tells the browser to empty its HTTP cache for the site', async () => {
    const signedIn = await register();

    const res = await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn));

    expect(res.headers['clear-site-data']).toBe('"cache"');
    // Not the theme: that is not the person's.
    expect(res.headers['clear-site-data']).not.toContain('storage');
  });

  it('cuts off the access token the browser held, with minutes left on it', async () => {
    const signedIn = await register();
    const cookie = cookieHeader(signedIn);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(200);

    await request(app).post('/api/auth/logout').set('Cookie', cookie);

    // A copy of the cookie that outlived the sign-out - a cached one, a stolen one.
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('drops every cookie the API sets, each at the path it was set at', async () => {
    const signedIn = await register();

    const cookies = cookiesOf(
      await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn)),
    );

    const paths = {
      at: '/',
      rt: '/api/auth',
      tf: '/api/auth',
      pg: '/api/account/password',
      gs: '/api/auth/google',
    };
    for (const [name, path] of Object.entries(paths)) {
      expect(cookies[name], `${name} is cleared`).toMatch(/Expires=Thu, 01 Jan 1970/);
      expect(cookies[name], `${name} at its own path`).toContain(`Path=${path}`);
    }
    expect(Object.keys(cookies).sort()).toEqual(Object.keys(paths).sort());
  });

  it('ends the whole sign-in even when the token it carries was rotated a moment ago', async () => {
    await register();
    const phone = await login({ email: VALID.email, password: VALID.password });
    const laptop = await login({ email: VALID.email, password: VALID.password });
    // Another tab refreshed first; the sign-out was sent with the token from before that, and the
    // refresh's answer - the new cookies - is the one the browser ends up holding.
    const before = cookieHeader(laptop);
    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', before);
    expect(refreshed.status).toBe(200);

    expect((await request(app).post('/api/auth/logout').set('Cookie', before)).status).toBe(204);

    const holding = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', cookieHeader(refreshed));
    expect(holding.status).toBe(401);
    // One browser's sign-in, not the account's: the phone is another family.
    expect(
      (await request(app).post('/api/auth/refresh').set('Cookie', cookieHeader(phone))).status,
    ).toBe(200);
  });

  it('is recorded once, however many tabs send it', async () => {
    const signedIn = await register();
    const user = await UserModel.findOne({ email: VALID.email });
    const scope = { action: 'auth.logout', actorUserId: user!._id };

    await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn));
    await request(app).post('/api/auth/logout').set('Cookie', cookieHeader(signedIn));

    await waitForAuditCount(scope, 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(await AuditLogModel.countDocuments(scope)).toBe(1);
  });
});
