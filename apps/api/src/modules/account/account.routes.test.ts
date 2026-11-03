import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createMemoryMailer, type Mailer } from '../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  lockAccountBeforeNextClaim,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { createAuthService, LOCKOUT_MINUTES, MAX_FAILED_LOGINS } from '../auth/auth.service.js';
import { hashPassword, verifyPassword } from '../auth/password/password.js';
import { PasswordResetTokenModel } from '../auth/password-reset/password-reset-token.model.js';
import { RefreshSessionModel } from '../auth/session/refresh-session.model.js';
import { UserModel } from '../users/user.model.js';

useMemoryMongo();

const env = createTestEnv();
const mailer = createMemoryMailer();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  mailer,
});

afterEach(() => {
  vi.restoreAllMocks();
  mailer.clear();
  mailer.failWith(null);
});

const PASSWORD = 'correct horse battery staple';
const NEW_PASSWORD = 'a brand new passphrase 42';
const PASSWORD_HASH = await hashPassword(PASSWORD);
const EMAIL = 'shalom@example.com';

const makeUser = (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: EMAIL,
    displayName: 'Shalom',
    passwordHash: PASSWORD_HASH,
    emailVerified: true,
    ...overrides,
  });

/** The `Cookie` header a browser would send back after this response. */
const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const signInAs = async (email: string, password = PASSWORD) => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return cookieHeader(res);
};
const signIn = (password = PASSWORD) => signInAs(EMAIL, password);

/** One cookie of a `Cookie` header: `at` is the access token, `rt` the refresh token. */
const cookieOf = (header: string, name: 'at' | 'rt'): string =>
  header
    .split('; ')
    .filter((c) => c.startsWith(`${name}=`))
    .join('; ');

const makeBystander = () =>
  UserModel.create({
    email: 'bystander@example.com',
    displayName: 'Bystander',
    passwordHash: PASSWORD_HASH,
    emailVerified: true,
  });

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);
const account = (cookie: string) => request(app).get('/api/account').set('Cookie', cookie);
const rename = (cookie: string, body: unknown) =>
  request(app)
    .patch('/api/account')
    .set('Cookie', cookie)
    .send(body as object);
const changePassword = (cookie: string, body: unknown) =>
  request(app)
    .post('/api/account/password')
    .set('Cookie', cookie)
    .send(body as object);
const signOutOthers = (cookie: string, body: unknown = {}) =>
  request(app)
    .post('/api/auth/sign-out-others')
    .set('Cookie', cookie)
    .send(body as object);

/** A session for an account that cannot sign in with a password. */
const sessionFor = async (userId: string): Promise<string> => {
  const user = await UserModel.findById(userId);
  const tokens = await createAuthService({
    env,
    logger: createTestLogger(env),
  }).issueSession(user!, { ip: undefined, userAgent: undefined });
  return `at=${tokens.accessToken}; rt=${tokens.refreshToken}`;
};

const storedUser = () =>
  UserModel.findOne({ email: EMAIL }).select('+passwordHash +failedLoginCount +lockedUntil');

describe('GET /api/account', () => {
  it('needs a session', async () => {
    const res = await request(app).get('/api/account');
    expect(res.status).toBe(401);
  });

  it('is closed to an account whose email is not verified', async () => {
    await makeUser({ emailVerified: false });
    const res = await account(await signIn());
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('says how the account signs in, and never shows the hash', async () => {
    await makeUser({ googleId: 'google-sub-1' });

    const res = await account(await signIn());

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: EMAIL, displayName: 'Shalom' });
    expect(res.body.signIn).toEqual({ password: true, google: true });
    expect(JSON.stringify(res.body)).not.toContain('argon2');
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
  });

  it('reports a Google-only account as having no password', async () => {
    await makeUser({ passwordHash: undefined, googleId: 'google-sub-1' });
    const user = await UserModel.findOne({ email: EMAIL });
    const cookie = await sessionFor(user!._id.toString());

    const res = await account(cookie);

    expect(res.body.signIn).toEqual({ password: false, google: true });
  });
});

describe('PATCH /api/account', () => {
  it('needs a session', async () => {
    const res = await request(app).patch('/api/account').send({ displayName: 'Shalom K' });
    expect(res.status).toBe(401);
  });

  it('changes the name, trimmed, and every later request sees it', async () => {
    const { _id: userId } = await makeUser();
    const cookie = await signIn();

    const res = await rename(cookie, { displayName: '  Shalom Kumer  ' });

    expect(res.status).toBe(200);
    expect(res.body.user.displayName).toBe('Shalom Kumer');
    expect((await me(cookie)).body.user.displayName).toBe('Shalom Kumer');
    await waitForAuditCount(
      { action: 'account.rename', outcome: 'success', actorUserId: userId },
      1,
    );
  });

  it('keeps the other sessions: a name is not a credential', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();

    await rename(laptop, { displayName: 'Shalom K' });

    expect((await me(phone)).status).toBe(200);
  });

  it.each([
    ['too short', { displayName: 'S' }],
    ['only spaces', { displayName: '    ' }],
    ['too long', { displayName: 'x'.repeat(81) }],
    ['missing', {}],
    ['not a string', { displayName: 42 }],
    ['a field it must not accept', { displayName: 'Shalom K', role: 'admin' }],
  ])('refuses a name that is %s', async (_label, body) => {
    await makeUser();
    const cookie = await signIn();

    const res = await rename(cookie, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const user = await UserModel.findOne({ email: EMAIL });
    expect(user!.displayName).toBe('Shalom');
    expect(user!.role).toBe('user');
  });

  it('refuses a body that is not JSON', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await request(app)
      .patch('/api/account')
      .set('Cookie', cookie)
      .type('form')
      .send('displayName=Shalom+K');

    expect(res.status).toBe(415);
  });
});

describe('POST /api/account/password', () => {
  const change = (cookie: string, overrides: Record<string, unknown> = {}) =>
    changePassword(cookie, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD, ...overrides });

  it('needs a session', async () => {
    const res = await request(app)
      .post('/api/account/password')
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(401);
  });

  it('is closed to an account whose email is not verified', async () => {
    await makeUser({ emailVerified: false });
    const res = await change(await signIn());
    expect(res.status).toBe(403);
    expect((await storedUser())!.sessionVersion).toBe(0);
  });

  it('sets the new password, ends every other session, and keeps this browser signed in', async () => {
    const { _id: userId } = await makeUser();
    const phone = await signIn();
    const laptop = await signIn();

    const res = await change(laptop);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });

    // This browser got a fresh session, set as cookies...
    const fresh = cookieHeader(res);
    expect(fresh).toMatch(/at=[^;]+/);
    expect(fresh).toMatch(/rt=[^;]+/);
    expect((await me(fresh)).status).toBe(200);
    expect((await refresh(fresh)).status).toBe(200);

    // ...and every session that existed before is dead, this browser's old one included.
    expect((await me(phone)).status).toBe(401);
    expect((await refresh(phone)).status).toBe(401);
    expect((await me(laptop)).status).toBe(401);
    expect((await refresh(laptop)).status).toBe(401);

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(oldLogin.status).toBe(401);
    expect((await me(await signIn(NEW_PASSWORD))).status).toBe(200);

    const user = await storedUser();
    expect(user!.sessionVersion).toBe(1);
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user!.emailVerified).toBe(true);
    await waitForAuditCount(
      { action: 'account.password_change', outcome: 'success', actorUserId: userId },
      1,
    );
  });

  it('leaves exactly one live refresh session behind', async () => {
    const user = await makeUser();
    await signIn();
    const cookie = await signIn();

    await change(cookie);

    const live = await RefreshSessionModel.countDocuments({
      userId: user._id,
      revokedAt: { $exists: false },
    });
    expect(live).toBe(1);
  });

  it('emails the owner, without the password in it', async () => {
    await makeUser();

    await change(await signIn());

    await vi.waitFor(() => {
      expect(mailer.sent).toHaveLength(1);
    });
    const notice = mailer.sent[0]!;
    expect(notice.to).toBe(EMAIL);
    expect(notice.subject).toBe('הסיסמה שלך שונתה');
    for (const text of [notice.text, notice.html ?? '']) {
      expect(text).not.toContain(NEW_PASSWORD);
      expect(text).not.toContain(PASSWORD);
    }
  });

  it('still succeeds when the notice cannot be sent', async () => {
    await makeUser();
    const cookie = await signIn();
    mailer.failWith(new Error('mail provider down'));

    const res = await change(cookie);

    expect(res.status).toBe(200);
    expect((await me(await signIn(NEW_PASSWORD))).status).toBe(200);
  });

  it('does not wait for the notice: a mailer that hangs does not hold the answer', async () => {
    await makeUser();
    const slowMailer: Mailer = { send: () => new Promise<void>(() => undefined) };
    const slowApp = createApp({
      env,
      logger: createTestLogger(env),
      isDatabaseConnected: () => true,
      mailer: slowMailer,
    });

    const res = await request(slowApp)
      .post('/api/account/password')
      .set('Cookie', await signIn())
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });

    expect(res.status).toBe(200);
  });

  it('kills a reset link that was asked for earlier', async () => {
    const user = await makeUser();
    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash: 'a'.repeat(64),
      email: EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await change(await signIn());

    expect(await PasswordResetTokenModel.countDocuments({ userId: user._id })).toBe(0);
  });

  it('refuses a wrong current password and changes nothing', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();

    const res = await change(laptop, { currentPassword: 'not the password at all' });

    // 400, never 401: a 401 tells the web app the session is gone.
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    expect(res.headers['set-cookie']).toBeUndefined();
    const user = await storedUser();
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.sessionVersion).toBe(0);
    expect(user!.failedLoginCount).toBe(1);
    expect((await me(phone)).status).toBe(200);
    expect((await me(laptop)).status).toBe(200);
    expect(mailer.sent).toHaveLength(0);
    await waitForAuditEntry({
      action: 'account.password_change',
      outcome: 'failure',
      'metadata.reason': 'wrong_password',
    });
  });

  it(`locks the account after ${MAX_FAILED_LOGINS} wrong passwords - the login page's lock`, async () => {
    await makeUser();
    const cookie = await signIn();

    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      const res = await change(cookie, { currentPassword: `wrong guess number ${String(i)}` });
      expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    }

    // Even the right password is refused now, here...
    const locked = await change(cookie);
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    // ...and on the login page: one lock, not two counters.
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(login.status).toBe(429);

    const user = await storedUser();
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    expect(user!.lockedUntil!.getTime()).toBeLessThanOrEqual(
      Date.now() + LOCKOUT_MINUTES * 60 * 1000,
    );
  });

  it(
    `checks only ${MAX_FAILED_LOGINS} of the guesses that all arrive at the same moment`,
    { timeout: 20_000 },
    async () => {
      const { _id: userId } = await makeUser();
      const cookie = await signIn();

      const results = await Promise.all(
        Array.from({ length: 20 }, (_unused, i) =>
          change(cookie, { currentPassword: `parallel guess number ${String(i)}` }),
        ),
      );

      // The attempt is claimed before the password is looked at: the rest never get that far.
      const statuses = results.map((res) => res.status);
      expect(statuses.filter((s) => s === 400)).toHaveLength(MAX_FAILED_LOGINS);
      expect(statuses.filter((s) => s === 429)).toHaveLength(20 - MAX_FAILED_LOGINS);
      const user = await storedUser();
      expect(user!.failedLoginCount).toBe(MAX_FAILED_LOGINS);
      expect(user!.lockedUntil).toBeInstanceOf(Date);
      expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
      await waitForAuditCount(
        {
          action: 'account.password_change',
          'metadata.reason': 'wrong_password',
          actorUserId: userId,
        },
        MAX_FAILED_LOGINS,
      );
    },
  );

  it('refuses even the right current password when the account was locked after the request read it', async () => {
    await makeUser();
    const cookie = await signIn();
    // Guesses in flight lock the account between this request's read and its claim.
    lockAccountBeforeNextClaim(EMAIL);

    const res = await change(cookie);

    // The claim comes first: a right password that loses it is never checked, so nothing changes.
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(res.headers['set-cookie']).toBeUndefined();
    const user = await storedUser();
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.sessionVersion).toBe(0);
    expect(user!.failedLoginCount).toBe(0);
    expect(mailer.sent).toHaveLength(0);
    await waitForAuditEntry({
      action: 'account.password_change',
      outcome: 'failure',
      'metadata.reason': 'locked',
    });
  });

  it('changes the password on the last attempt before the limit, and does not leave the account locked', async () => {
    await makeUser();
    const cookie = await signIn();
    await UserModel.updateOne(
      { email: EMAIL },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS - 1 } },
    );

    const res = await change(cookie);

    expect(res.status).toBe(200);
    const user = await storedUser();
    expect(user!.failedLoginCount).toBe(0);
    expect(user!.lockedUntil).toBeUndefined();
  });

  it('forgives the guesses, and lifts the lock the attempt set, when the right password is followed by a refusal', async () => {
    await makeUser();
    const cookie = await signIn();
    // One guess short of the limit: the claim of this attempt reaches it, and locks.
    await UserModel.updateOne(
      { email: EMAIL },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS - 1 } },
    );

    // The current password is right; the new one is refused over the address.
    const res = await change(cookie, { newPassword: `${EMAIL} is my new password` });

    expect(res.status).toBe(400);
    const user = await storedUser();
    expect(user!.failedLoginCount).toBe(0);
    expect(user!.lockedUntil).toBeUndefined();
  });

  it('shares the count with the login page', async () => {
    await makeUser();
    const cookie = await signIn();
    for (let i = 0; i < MAX_FAILED_LOGINS - 1; i += 1) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: EMAIL, password: `wrong guess number ${String(i)}` });
    }

    // One more wrong guess - made here - is the one that locks.
    await change(cookie, { currentPassword: 'one wrong guess too many' });

    expect((await storedUser())!.lockedUntil).toBeInstanceOf(Date);
  });

  it('counts guesses sent at the same moment: none is lost', async () => {
    await makeUser();
    const cookie = await signIn();

    const results = await Promise.all(
      Array.from({ length: 4 }, (_unused, i) =>
        change(cookie, { currentPassword: `parallel guess number ${String(i)}` }),
      ),
    );

    for (const res of results) expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    expect((await storedUser())!.failedLoginCount).toBe(4);
  });

  it('works again once the lock has run out, and clears the count', async () => {
    await makeUser();
    const cookie = await signIn();
    await UserModel.updateOne(
      { email: EMAIL },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS, lockedUntil: new Date(Date.now() - 1000) } },
    );

    const res = await change(cookie);

    expect(res.status).toBe(200);
    const user = await storedUser();
    expect(user!.failedLoginCount).toBe(0);
    expect(user!.lockedUntil).toBeUndefined();
  });

  it('clears earlier wrong guesses when the change succeeds', async () => {
    await makeUser();
    const cookie = await signIn();
    await change(cookie, { currentPassword: 'a wrong guess' });
    expect((await storedUser())!.failedLoginCount).toBe(1);

    await change(cookie);

    expect((await storedUser())!.failedLoginCount).toBe(0);
  });

  it('refuses an account that has no password, and changes nothing', async () => {
    await makeUser({ passwordHash: undefined, googleId: 'google-sub-1' });
    const user = await UserModel.findOne({ email: EMAIL });
    const cookie = await sessionFor(user!._id.toString());

    const res = await change(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_PASSWORD');
    const after = await storedUser();
    expect(after!.passwordHash).toBeUndefined();
    expect(after!.sessionVersion).toBe(0);
    expect((await me(cookie)).status).toBe(200);
  });

  it.each([
    ['shorter than the policy', { newPassword: 'short' }],
    ['only whitespace', { newPassword: '          ' }],
    ['longer than the hasher accepts', { newPassword: 'x'.repeat(129) }],
    ['the same as the current one', { newPassword: PASSWORD }],
    ['missing', { newPassword: undefined }],
    ['accompanied by a field it must not accept', { role: 'admin' }],
  ])('refuses a new password that is %s, before the old one is even checked', async (_l, extra) => {
    await makeUser();
    const cookie = await signIn();

    const res = await change(cookie, extra);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const user = await storedUser();
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.sessionVersion).toBe(0);
    expect(user!.failedLoginCount).toBe(0);
  });

  it('refuses a bad new password before it looks at the current one: a wrong guess is not counted', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await change(cookie, { currentPassword: 'not it at all', newPassword: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await storedUser())!.failedLoginCount).toBe(0);
  });

  it('records the change and tells the owner even when ending the old sessions fails afterwards', async () => {
    const { _id: userId } = await makeUser();
    const cookie = await signIn();
    vi.spyOn(RefreshSessionModel, 'updateMany').mockRejectedValueOnce(new Error('db hiccup'));

    const res = await change(cookie);

    expect(res.status).toBe(500);
    const user = await storedUser();
    expect(await verifyPassword(user!.passwordHash!, NEW_PASSWORD)).toBe(true);
    expect(user!.sessionVersion).toBe(1);
    await vi.waitFor(() => {
      expect(mailer.sent).toHaveLength(1);
    });
    await waitForAuditCount(
      { action: 'account.password_change', outcome: 'success', actorUserId: userId },
      1,
    );
    // The sweep failed, but the version moved: the old session is dead all the same.
    expect((await me(cookie)).status).toBe(401);
  });

  it('refuses a missing current password', async () => {
    await makeUser();
    const res = await changePassword(await signIn(), { newPassword: NEW_PASSWORD });
    expect(res.status).toBe(400);
  });

  it('refuses a new password that contains the email address, and keeps every session', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await change(cookie, { newPassword: `my ${EMAIL} passphrase` });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      { path: 'newPassword', message: 'must not contain your email address' },
    ]);
    await waitForAuditEntry({
      action: 'account.password_change',
      outcome: 'failure',
      'metadata.reason': 'contains_email',
    });
    const user = await storedUser();
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.sessionVersion).toBe(0);
    expect((await me(cookie)).status).toBe(200);
  });

  it('refuses a body that is not JSON', async () => {
    await makeUser();
    const res = await request(app)
      .post('/api/account/password')
      .set('Cookie', await signIn())
      .type('form')
      .send(`currentPassword=${PASSWORD}&newPassword=${NEW_PASSWORD}`);
    expect(res.status).toBe(415);
  });

  it('refuses to overwrite a password that changed while the new one was being hashed', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();
    const otherHash = await hashPassword('somebody elses passphrase 99');
    await UserModel.updateOne(
      { email: EMAIL },
      { $set: { failedLoginCount: MAX_FAILED_LOGINS - 1 } },
    );
    const original = UserModel.findOneAndUpdate.bind(UserModel) as unknown as (
      ...args: unknown[]
    ) => unknown;
    // The claim of the attempt is a findOneAndUpdate with an update pipeline (an array) and passes
    // through; the write of the new password is the other one, and a reset lands just before it.
    vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementation(((...args: unknown[]) => {
      if (Array.isArray(args[1])) return original(...args);
      return UserModel.updateOne({ email: EMAIL }, { $set: { passwordHash: otherHash } }).then(() =>
        original(...args),
      );
    }) as never);

    const res = await change(laptop);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    const user = await storedUser();
    expect(user!.passwordHash).toBe(otherHash);
    expect(user!.sessionVersion).toBe(0);
    // The current password was right: the guesses are forgiven and the lock this attempt set is lifted.
    expect(user!.failedLoginCount).toBe(0);
    expect(user!.lockedUntil).toBeUndefined();
    expect((await me(phone)).status).toBe(200);
    await waitForAuditEntry({
      action: 'account.password_change',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });
});

describe('POST /api/auth/sign-out-others', () => {
  it('needs a session', async () => {
    const res = await request(app).post('/api/auth/sign-out-others').send({});
    expect(res.status).toBe(401);
  });

  it('ends every other session and keeps this browser signed in, with the password untouched', async () => {
    const { _id: userId } = await makeUser();
    const phone = await signIn();
    const laptop = await signIn();

    const res = await signOutOthers(laptop);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const fresh = cookieHeader(res);
    expect((await me(fresh)).status).toBe(200);
    expect((await refresh(fresh)).status).toBe(200);

    expect((await me(phone)).status).toBe(401);
    expect((await refresh(phone)).status).toBe(401);
    expect((await me(laptop)).status).toBe(401);

    const user = await storedUser();
    expect(user!.sessionVersion).toBe(1);
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect((await me(await signIn())).status).toBe(200);
    expect(mailer.sent).toHaveLength(0);
    await waitForAuditCount(
      { action: 'account.sign_out_others', outcome: 'success', actorUserId: userId },
      1,
    );
  });

  it('refuses a caller who holds only the access cookie, and gives it nothing', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();

    const res = await signOutOthers(cookieOf(laptop, 'at'));

    expect(res.status).toBe(401);
    // No new refresh token: a 15-minute pass must not become a 30-day session.
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await storedUser())!.sessionVersion).toBe(0);
    expect((await me(phone)).status).toBe(200);
    expect((await me(laptop)).status).toBe(200);
    await waitForAuditEntry({
      action: 'account.sign_out_others',
      outcome: 'failure',
      'metadata.reason': 'no_refresh_token',
    });
  });

  it('treats a refresh cookie that is not a string as none: a refusal, not a crash', async () => {
    await makeUser();
    const cookie = await signIn();

    // `cookie-parser` turns a value that starts with `j:` into an object.
    const res = await signOutOthers(`${cookieOf(cookie, 'at')}; rt=j:{"a":1}`);

    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await storedUser())!.sessionVersion).toBe(0);
  });

  it('refuses a refresh token that belongs to another account', async () => {
    await makeUser();
    const bystander = await makeBystander();
    const mine = await signIn();
    const theirs = await signInAs('bystander@example.com');

    const res = await signOutOthers(`${cookieOf(mine, 'at')}; ${cookieOf(theirs, 'rt')}`);

    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await storedUser())!.sessionVersion).toBe(0);
    expect((await UserModel.findById(bystander._id))!.sessionVersion).toBe(0);
    expect((await me(mine)).status).toBe(200);
    expect((await me(theirs)).status).toBe(200);
  });

  it.each([
    ['revoked', { revokedAt: new Date() }],
    ['expired', { expiresAt: new Date(Date.now() - 1000) }],
    ['already used and replaced', { replacedByHash: 'f'.repeat(64) }],
  ])('refuses a refresh token that is %s', async (_label, patch) => {
    const user = await makeUser();
    const cookie = await signIn();
    // What is dead is the refresh token this request presents. The access token's own sign-in has to stay
    // live, or it is stopped at the door before the route looks at anything (auth.middleware.test.ts): a
    // second, live row of the same family keeps it going.
    const presented = (await RefreshSessionModel.findOne({ userId: user._id }))!;
    await RefreshSessionModel.create({
      userId: user._id,
      tokenHash: 'e'.repeat(64),
      familyId: presented.familyId,
      sessionVersion: 0,
      signedInAt: presented.signedInAt,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    await RefreshSessionModel.updateOne({ _id: presented._id }, { $set: patch });

    const res = await signOutOthers(cookie);

    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await storedUser())!.sessionVersion).toBe(0);
    await waitForAuditEntry({
      action: 'account.sign_out_others',
      outcome: 'failure',
      'metadata.reason': 'refresh_token_not_live',
    });
  });

  it('gives way to a change that lands in between, and does not end anything', async () => {
    await makeUser();
    const cookie = await signIn();
    const original = UserModel.findOneAndUpdate.bind(UserModel) as unknown as (
      ...args: unknown[]
    ) => unknown;
    // The version moves just before this action's own write: the filter must notice.
    vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementationOnce(((...args: unknown[]) =>
      UserModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } }).then(() =>
        original(...args),
      )) as never);

    const res = await signOutOthers(cookie);

    expect(res.status).toBe(401);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await storedUser())!.sessionVersion).toBe(1);
    await waitForAuditEntry({
      action: 'account.sign_out_others',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });

  it('works for an account that signs in with Google only', async () => {
    await makeUser({ passwordHash: undefined, googleId: 'google-sub-1' });
    const user = await UserModel.findOne({ email: EMAIL });
    const phone = await sessionFor(user!._id.toString());
    const laptop = await sessionFor(user!._id.toString());

    const res = await signOutOthers(laptop);

    expect(res.status).toBe(200);
    expect((await me(phone)).status).toBe(401);
    expect((await me(cookieHeader(res))).status).toBe(200);
  });

  it('refuses a body with anything in it', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await signOutOthers(cookie, { all: true });

    expect(res.status).toBe(400);
    expect((await storedUser())!.sessionVersion).toBe(0);
    expect((await me(cookie)).status).toBe(200);
  });

  it('refuses a body that is not JSON', async () => {
    await makeUser();
    const res = await request(app)
      .post('/api/auth/sign-out-others')
      .set('Cookie', await signIn())
      .type('form')
      .send('x=1');
    expect(res.status).toBe(415);
  });
});

describe('other accounts', () => {
  it.each([
    [
      'changing a password',
      (cookie: string) =>
        changePassword(cookie, { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }),
    ],
    ['signing out the other devices', (cookie: string) => signOutOthers(cookie)],
  ])('are left alone by %s', async (_label, act) => {
    await makeUser();
    const bystander = await makeBystander();
    const theirs = await signInAs('bystander@example.com');
    await PasswordResetTokenModel.create({
      userId: bystander._id,
      tokenHash: 'b'.repeat(64),
      email: 'bystander@example.com',
      expiresAt: new Date(Date.now() + 60_000),
    });

    const res = await act(await signIn());

    expect(res.status).toBe(200);
    expect((await me(theirs)).status).toBe(200);
    expect((await refresh(theirs)).status).toBe(200);
    expect((await UserModel.findById(bystander._id))!.sessionVersion).toBe(0);
    expect(await PasswordResetTokenModel.countDocuments({ userId: bystander._id })).toBe(1);
  });
});
