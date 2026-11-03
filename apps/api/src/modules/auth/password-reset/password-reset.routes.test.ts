import { pino } from 'pino';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { sha256Hex } from '../../../platform/crypto/random-token.js';
import { createMemoryMailer, type Mailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  totpNow,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { createAuthService } from '../auth.service.js';
import { hashPassword, verifyPassword } from '../password/password.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { PasswordResetTokenModel } from './password-reset-token.model.js';
import {
  PASSWORD_RESET_TTL_MINUTES,
  RESET_REQUEST_COOLDOWN_SECONDS,
} from './password-reset.service.js';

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
const TOKEN_PATTERN = /reset-password#token=([A-Za-z0-9_-]{43})/;
const EMAIL = 'shalom@example.com';

const makeUser = (email = EMAIL, overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email,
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

const signIn = async (email = EMAIL, password = PASSWORD) => {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return cookieHeader(res);
};

const askForReset = (email: string) =>
  request(app).post('/api/auth/password-reset/request').send({ email });

const redeem = (body: unknown) =>
  request(app)
    .post('/api/auth/password-reset')
    .send(body as object);

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);

const mailCount = () => mailer.sent.length;
const waitForMail = (count: number) =>
  vi.waitFor(() => {
    expect(mailer.sent).toHaveLength(count);
  });

/** Ask for a link and return the token that was emailed. */
const requestToken = async (email = EMAIL): Promise<string> => {
  const before = mailCount();
  expect((await askForReset(email)).status).toBe(202);
  await waitForMail(before + 1);
  const token = TOKEN_PATTERN.exec(mailer.sent.at(-1)?.text ?? '')?.[1];
  expect(token).toBeDefined();
  return token!;
};

/** Let the cooldown pass without waiting a minute. */
const passCooldown = (email = EMAIL) =>
  UserModel.updateOne(
    { email },
    {
      $set: {
        passwordResetSentAt: new Date(Date.now() - (RESET_REQUEST_COOLDOWN_SECONDS + 1) * 1000),
      },
    },
  );

describe('POST /api/auth/password-reset/request', () => {
  it('emails a single-use link to the address, storing only its hash', async () => {
    const user = await makeUser();

    const res = await askForReset(EMAIL);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true });
    await waitForMail(1);

    const email = mailer.sent[0]!;
    expect(email.to).toBe(EMAIL);
    expect(email.subject).toBe('איפוס הסיסמה שלך');
    const token = TOKEN_PATTERN.exec(email.text)?.[1];
    expect(token).toBeDefined();
    expect(email.text).toContain(`http://localhost:5173/reset-password#token=${token}`);
    expect(email.html).toContain(`href="http://localhost:5173/reset-password#token=${token}"`);

    const rows = await PasswordResetTokenModel.find({ userId: user._id });
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.tokenHash).not.toBe(token);
    expect(row.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.email).toBe(EMAIL);
    expect(row.usedAt).toBeFalsy();

    const ttlMs = PASSWORD_RESET_TTL_MINUTES * 60 * 1000;
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + ttlMs - 5_000);
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + ttlMs);

    await waitForAuditCount(
      { action: 'auth.password_reset_requested', outcome: 'success', actorUserId: user._id },
      1,
    );
  });

  it('escapes the display name inside the HTML body', async () => {
    await makeUser(EMAIL, { displayName: '<b>Shalom</b> & "co"' });

    await askForReset(EMAIL);
    await waitForMail(1);

    const html = mailer.sent[0]!.html ?? '';
    expect(html).toContain('&lt;b&gt;Shalom&lt;/b&gt; &amp; &quot;co&quot;');
    expect(html).not.toContain('<b>Shalom</b>');
  });

  it('answers an unknown address exactly like a known one, and sends nothing', async () => {
    await makeUser();

    const known = await askForReset(EMAIL);
    await waitForMail(1);
    const unknown = await askForReset('nobody@example.com');
    await waitForAuditEntry({
      action: 'auth.password_reset_requested',
      outcome: 'failure',
      'metadata.reason': 'unknown_email',
    });

    expect(unknown.status).toBe(known.status);
    expect(unknown.body).toEqual(known.body);
    expect(mailer.sent).toHaveLength(1);
    expect(await PasswordResetTokenModel.countDocuments({})).toBe(1);
  });

  it('answers a suspended account like any other, and sends nothing', async () => {
    await makeUser(EMAIL, { status: 'suspended' });

    const res = await askForReset(EMAIL);
    await waitForAuditEntry({
      action: 'auth.password_reset_requested',
      outcome: 'failure',
      'metadata.reason': 'suspended',
    });

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true });
    expect(mailer.sent).toHaveLength(0);
    expect(await PasswordResetTokenModel.countDocuments({})).toBe(0);
  });

  it('tells a Google-only account to sign in with Google - no link, no token', async () => {
    await UserModel.create({
      email: EMAIL,
      displayName: 'Shalom',
      googleId: 'google-sub-1',
      emailVerified: true,
    });

    const res = await askForReset(EMAIL);
    await waitForMail(1);

    expect(res.status).toBe(202);
    const email = mailer.sent[0]!;
    expect(email.to).toBe(EMAIL);
    expect(email.text).toContain('Google');
    expect(email.text).toContain('http://localhost:5173/login');
    expect(email.text).not.toContain('reset-password');
    expect(email.html).not.toContain('reset-password');
    expect(await PasswordResetTokenModel.countDocuments({})).toBe(0);
  });

  it('treats an account with both Google and a password like a password account', async () => {
    const user = await makeUser(EMAIL, { googleId: 'google-sub-2' });

    await askForReset(EMAIL);
    await waitForMail(1);

    expect(mailer.sent[0]!.text).toMatch(TOKEN_PATTERN);
    expect(await PasswordResetTokenModel.countDocuments({ userId: user._id })).toBe(1);
  });

  it('sends a second email only after the cooldown, and the older link dies with it', async () => {
    await makeUser();
    const first = await requestToken();

    // Inside the cooldown: the same 202, no second email.
    const again = await askForReset(EMAIL);
    expect(again.status).toBe(202);
    await waitForAuditEntry({
      action: 'auth.password_reset_requested',
      outcome: 'failure',
      'metadata.reason': 'cooldown',
    });
    expect(mailer.sent).toHaveLength(1);

    await passCooldown();
    const second = await requestToken();

    expect(second).not.toBe(first);
    expect(await PasswordResetTokenModel.countDocuments({})).toBe(1);
    expect((await redeem({ token: first, password: NEW_PASSWORD })).body.error.code).toBe(
      'INVALID_RESET_TOKEN',
    );
    expect((await redeem({ token: second, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('sends one email when two requests arrive at once', async () => {
    const user = await makeUser();

    const [a, b] = await Promise.all([askForReset(EMAIL), askForReset(EMAIL)]);
    expect([a.status, b.status]).toEqual([202, 202]);
    // The link, and the refusal of the one that lost the cooldown: both carry the account.
    await waitForAuditCount({ action: 'auth.password_reset_requested', actorUserId: user._id }, 2);

    expect(mailer.sent).toHaveLength(1);
    expect(await PasswordResetTokenModel.countDocuments({})).toBe(1);
  });

  it('matches the address however it is written', async () => {
    await makeUser();

    expect((await askForReset('  Shalom@Example.COM ')).status).toBe(202);
    await waitForMail(1);
    expect(mailer.sent[0]!.to).toBe(EMAIL);
  });

  it('answers 202 and logs when the email cannot be sent', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'error' }, { write: (line: string) => void lines.push(line) });
    const failingMailer = createMemoryMailer();
    failingMailer.failWith(new Error('mail provider down'));
    const fragileApp = createApp({
      env,
      logger,
      isDatabaseConnected: () => true,
      mailer: failingMailer,
    });
    await makeUser();

    const res = await request(fragileApp)
      .post('/api/auth/password-reset/request')
      .send({ email: EMAIL });

    expect(res.status).toBe(202);
    await vi.waitFor(() => {
      expect(lines.some((line) => line.includes('Failed to handle a password-reset request'))).toBe(
        true,
      );
    });
    expect(lines.join('\n')).not.toContain('token=');
  });

  it('answers before the work is done: a mailer that hangs does not hold the reply', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const slowMailer: Mailer = { send: () => gate };
    const slowApp = createApp({
      env,
      logger: createTestLogger(env),
      isDatabaseConnected: () => true,
      mailer: slowMailer,
    });
    await makeUser();

    // If the route awaited the mailer first, this would never resolve.
    const res = await request(slowApp)
      .post('/api/auth/password-reset/request')
      .send({ email: EMAIL });
    release();

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true });
  });

  it('rejects a body that is not an email, has extra fields, or is not JSON', async () => {
    const bad = await Promise.all([
      request(app).post('/api/auth/password-reset/request').send({ email: 'not-an-email' }),
      request(app).post('/api/auth/password-reset/request').send({}),
      request(app).post('/api/auth/password-reset/request').send({ email: EMAIL, extra: 1 }),
    ]);
    for (const res of bad) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }

    const notJson = await request(app)
      .post('/api/auth/password-reset/request')
      .type('form')
      .send({ email: EMAIL });
    expect(notJson.status).toBe(415);
    expect(mailer.sent).toHaveLength(0);
  });
});

describe('POST /api/auth/password-reset', () => {
  it('sets the new password, ends every session, and signs nobody in', async () => {
    const user = await makeUser();
    const phone = await signIn();
    const laptop = await signIn();
    expect((await me(phone)).status).toBe(200);
    const token = await requestToken();

    const res = await redeem({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    // It only clears cookies: nothing in the response is a new session.
    const setCookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(setCookies.length).toBeGreaterThan(0);
    for (const cookie of setCookies) expect(cookie).toMatch(/^(at|rt|tf|pg|gs)=;/);
    // All of them, the add-password grant and the Google handshake too: nothing of the person stays (rule S9).
    expect(setCookies.map((cookie) => cookie.split('=')[0]).sort()).toEqual([
      'at',
      'gs',
      'pg',
      'rt',
      'tf',
    ]);

    // Access tokens minted before the reset are dead on the very next request...
    expect((await me(phone)).status).toBe(401);
    expect((await me(laptop)).status).toBe(401);
    // ...and so are the refresh tokens that could mint new ones.
    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', phone);
    expect(refreshed.status).toBe(401);

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(oldLogin.status).toBe(401);
    expect(oldLogin.body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await me(await signIn(EMAIL, NEW_PASSWORD))).status).toBe(200);

    await waitForAuditCount(
      { action: 'auth.password_reset', outcome: 'success', actorUserId: user._id },
      1,
    );
  });

  it('emails the owner that the password changed', async () => {
    await makeUser();
    const token = await requestToken();

    await redeem({ token, password: NEW_PASSWORD });

    await waitForMail(2);
    const notice = mailer.sent[1]!;
    expect(notice.to).toBe(EMAIL);
    expect(notice.subject).toBe('הסיסמה שלך שונתה');
    expect(notice.text).not.toContain(NEW_PASSWORD);
    expect(notice.html).not.toContain(NEW_PASSWORD);
  });

  it('still succeeds when the notice cannot be sent', async () => {
    await makeUser();
    const token = await requestToken();
    mailer.failWith(new Error('mail provider down'));

    const res = await redeem({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect((await me(await signIn(EMAIL, NEW_PASSWORD))).status).toBe(200);
  });

  it('does not wait for the notice: a mailer that hangs does not hold the answer', async () => {
    const user = await makeUser();
    const token = 'h'.repeat(43);
    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash: sha256Hex(token),
      email: EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const slowMailer: Mailer = { send: () => new Promise<void>(() => undefined) };
    const slowApp = createApp({
      env,
      logger: createTestLogger(env),
      isDatabaseConnected: () => true,
      mailer: slowMailer,
    });

    const res = await request(slowApp)
      .post('/api/auth/password-reset')
      .send({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
    expect((await me(await signIn(EMAIL, NEW_PASSWORD))).status).toBe(200);
  });

  it('refuses to set the password when the account is suspended while it is being hashed', async () => {
    await makeUser();
    const token = await requestToken();
    const consume = PasswordResetTokenModel.findOneAndUpdate.bind(
      PasswordResetTokenModel,
    ) as unknown as (...args: unknown[]) => unknown;
    // The link is spent right after the hash: suspend the account in between.
    vi.spyOn(PasswordResetTokenModel, 'findOneAndUpdate').mockImplementationOnce(((
      ...args: unknown[]
    ) =>
      UserModel.updateOne({ email: EMAIL }, { $set: { status: 'suspended' } }).then(() =>
        consume(...args),
      )) as never);

    const res = await redeem({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_RESET_TOKEN');
    const user = await UserModel.findOne({ email: EMAIL }).select('+passwordHash');
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.sessionVersion).toBe(0);
    await waitForAuditEntry({
      action: 'auth.password_reset',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });

  it('refuses to set the password when the address changes while it is being hashed', async () => {
    await makeUser();
    const token = await requestToken();
    const consume = PasswordResetTokenModel.findOneAndUpdate.bind(
      PasswordResetTokenModel,
    ) as unknown as (...args: unknown[]) => unknown;
    vi.spyOn(PasswordResetTokenModel, 'findOneAndUpdate').mockImplementationOnce(((
      ...args: unknown[]
    ) =>
      UserModel.updateOne({ email: EMAIL }, { $set: { email: 'moved@example.com' } }).then(() =>
        consume(...args),
      )) as never);

    const res = await redeem({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_RESET_TOKEN');
    const user = await UserModel.findOne({ email: 'moved@example.com' }).select('+passwordHash');
    expect(await verifyPassword(user!.passwordHash!, PASSWORD)).toBe(true);
    expect(user!.emailVerified).toBe(true);
    expect(user!.sessionVersion).toBe(0);
  });

  it('works once: the same link is refused the second time', async () => {
    await makeUser();
    const token = await requestToken();

    expect((await redeem({ token, password: NEW_PASSWORD })).status).toBe(200);
    const again = await redeem({ token, password: 'yet another passphrase 7' });

    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_RESET_TOKEN');
    // The second attempt changed nothing.
    expect((await me(await signIn(EMAIL, NEW_PASSWORD))).status).toBe(200);
  });

  it('lets only one of two simultaneous redemptions through', async () => {
    await makeUser();
    const token = await requestToken();

    const results = await Promise.all([
      redeem({ token, password: NEW_PASSWORD }),
      redeem({ token, password: 'yet another passphrase 7' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('gives one error for every kind of bad link', async () => {
    const user = await makeUser();
    // Taken once the account exists, so it comes after everything the test before this one did.
    const since = new Date();
    const superseded = await requestToken();
    await passCooldown();
    const expired = await requestToken();
    await PasswordResetTokenModel.updateOne(
      { userId: user._id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const bodies = [];
    for (const bad of ['A'.repeat(43), superseded, expired]) {
      const res = await redeem({ token: bad, password: NEW_PASSWORD });
      expect(res.status).toBe(400);
      bodies.push(res.body);
    }

    for (const body of bodies) expect(body).toEqual(bodies[0]);
    expect(bodies[0].error.code).toBe('INVALID_RESET_TOKEN');
    // The audit log, which only we read, still tells them apart. Only what happened since the test
    // began counts: it is written without being awaited, so the loser of a race in the test before
    // this one can land after the database was cleaned and would make it four.
    const sinceTheTestBegan = { createdAt: { $gt: since } };
    await waitForAuditEntry({
      action: 'auth.password_reset',
      outcome: 'failure',
      'metadata.reason': 'expired',
      ...sinceTheTestBegan,
    });
    await waitForAuditCount(
      { action: 'auth.password_reset', outcome: 'failure', ...sinceTheTestBegan },
      3,
    );
  });

  it('refuses a link after the account’s address changed', async () => {
    await makeUser();
    const token = await requestToken();
    await UserModel.updateOne({ email: EMAIL }, { $set: { email: 'moved@example.com' } });

    const res = await redeem({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('refuses a link after the account was suspended, and leaves the password alone', async () => {
    await makeUser();
    const token = await requestToken();
    await UserModel.updateOne({ email: EMAIL }, { $set: { status: 'suspended' } });

    const res = await redeem({ token, password: NEW_PASSWORD });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_RESET_TOKEN');
    await UserModel.updateOne({ email: EMAIL }, { $set: { status: 'active' } });
    expect((await signIn(EMAIL, PASSWORD)).length).toBeGreaterThan(0);
  });

  it('refuses a password that breaks the policy, and keeps the link usable', async () => {
    await makeUser();
    const token = await requestToken();

    const tooShort = await redeem({ token, password: 'short' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error.code).toBe('VALIDATION_ERROR');

    const blank = await redeem({ token, password: ' '.repeat(12) });
    expect(blank.status).toBe(400);

    const withEmail = await redeem({ token, password: 'my shalom@example.com secret' });
    expect(withEmail.status).toBe(400);
    expect(withEmail.body.error.code).toBe('VALIDATION_ERROR');
    expect(withEmail.body.error.details).toEqual([
      { path: 'password', message: 'must not contain your email address' },
    ]);

    const withLocalPart = await redeem({ token, password: 'Shalom is my favourite name' });
    expect(withLocalPart.status).toBe(400);

    // None of those spent the link.
    expect((await redeem({ token, password: NEW_PASSWORD })).status).toBe(200);
  });

  it('rejects a malformed token, a missing field, an extra field, and a body that is not JSON', async () => {
    const token = await (async () => {
      await makeUser();
      return requestToken();
    })();

    const bad = await Promise.all([
      redeem({ token: 'short', password: NEW_PASSWORD }),
      redeem({ token: `${token}!`, password: NEW_PASSWORD }),
      redeem({ password: NEW_PASSWORD }),
      redeem({ token }),
      redeem({ token, password: NEW_PASSWORD, email: 'x@example.com' }),
      redeem({ token: { $ne: null }, password: NEW_PASSWORD }),
    ]);
    for (const res of bad) {
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }

    const notJson = await request(app)
      .post('/api/auth/password-reset')
      .type('form')
      .send({ token, password: NEW_PASSWORD });
    expect(notJson.status).toBe(415);
  });

  it('lifts a lockout and clears the failed-login count', async () => {
    await makeUser();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: EMAIL, password: 'wrong password!' });
    }
    const locked = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(locked.status).toBe(429);

    const token = await requestToken();
    expect((await redeem({ token, password: NEW_PASSWORD })).status).toBe(200);

    expect((await signIn(EMAIL, NEW_PASSWORD)).length).toBeGreaterThan(0);
  });

  it('verifies the address: the link reached the inbox, which is the proof verification asks for', async () => {
    // Nothing issues a reset link to an unverified account any more (it is sent the address-claim link,
    // address-claim.routes.test.ts), but a link issued before that still works.
    const user = await makeUser(EMAIL, { emailVerified: false });
    const token = 'S'.repeat(43);
    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash: sha256Hex(token),
      email: EMAIL,
      expiresAt: new Date(Date.now() + 3600_000),
    });

    await redeem({ token, password: NEW_PASSWORD });

    expect((await UserModel.findOne({ email: EMAIL }))?.emailVerified).toBe(true);
  });

  it('ends a sign-in whose refresh session the sweep never reached', async () => {
    await makeUser();
    const phone = await signIn();
    // The version moved, but the rows were not revoked: a crash between the two writes, or a
    // sign-in that finished after the sweep.
    await UserModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } });

    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', phone);

    expect(refreshed.status).toBe(401);
  });

  it('lets a session started under the current version refresh, also after a reset', async () => {
    await makeUser();
    const token = await requestToken();
    await redeem({ token, password: NEW_PASSWORD });

    const phone = await signIn(EMAIL, NEW_PASSWORD);
    const refreshed = await request(app).post('/api/auth/refresh').set('Cookie', phone);

    expect(refreshed.status).toBe(200);
    expect(
      (
        await RefreshSessionModel.find({ userId: (await UserModel.findOne({ email: EMAIL }))!._id })
      ).every((row) => row.sessionVersion === 1),
    ).toBe(true);
  });

  it('keeps a session from before the field existed working for a user who never reset', async () => {
    await makeUser();
    const phone = await signIn();
    await RefreshSessionModel.collection.updateMany({}, { $unset: { sessionVersion: 1 } });
    await UserModel.collection.updateMany({}, { $unset: { sessionVersion: 1 } });

    expect((await request(app).post('/api/auth/refresh').set('Cookie', phone)).status).toBe(200);
  });

  it('starts a working session for a user whose version has moved (the path Google sign-in uses)', async () => {
    const user = await makeUser();
    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 2 } });
    const fresh = await UserModel.findById(user._id);
    const service = createAuthService({ env, logger: createTestLogger(env) });

    const tokens = await service.issueSession(fresh!, { ip: undefined, userAgent: undefined });

    expect((await me(`at=${tokens.accessToken}`)).status).toBe(200);
    const refreshed = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', `rt=${tokens.refreshToken}`);
    expect(refreshed.status).toBe(200);
  });

  it('leaves other people’s sessions alone', async () => {
    await makeUser();
    await makeUser('other@example.com');
    const others = await signIn('other@example.com');
    const token = await requestToken();

    await redeem({ token, password: NEW_PASSWORD });

    expect((await me(others)).status).toBe(200);
  });

  it('never stores or returns the new password or the link in the audit log', async () => {
    const user = await makeUser();
    const token = await requestToken();
    await redeem({ token, password: NEW_PASSWORD });
    await waitForAuditCount(
      { action: 'auth.password_reset', outcome: 'success', actorUserId: user._id },
      1,
    );

    const { AuditLogModel } = await import('../../audit/audit-log.model.js');
    const dump = JSON.stringify(await AuditLogModel.find({}).lean());
    expect(dump).not.toContain(token);
    expect(dump).not.toContain(NEW_PASSWORD);
  });
});

describe('POST /api/auth/password-reset for an account with two-factor on', () => {
  const wrongCode = (secret: string): string =>
    totpNow(secret, 0) === '000000' ? '111111' : '000000';

  const protectedUser = async () => {
    const user = await makeUser();
    const secret = await enableTwoFactorFor(user._id, env);
    return { user, secret };
  };

  it('resets with the link AND a right code', async () => {
    const { user, secret } = await protectedUser();
    const token = await requestToken();

    const res = await redeem({ token, password: NEW_PASSWORD, twoFactorCode: totpNow(secret) });

    expect(res.status).toBe(200);
    const row = await UserModel.findById(user._id).select('+passwordHash');
    expect(await verifyPassword(row!.passwordHash!, NEW_PASSWORD)).toBe(true);
  });

  it('asks for the code without spending the link', async () => {
    const { user, secret } = await protectedUser();
    const token = await requestToken();

    const asked = await redeem({ token, password: NEW_PASSWORD });

    expect(asked.status).toBe(400);
    expect(asked.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');
    const row = await UserModel.findById(user._id).select('+passwordHash +twoFactorFailedCount');
    expect(await verifyPassword(row!.passwordHash!, PASSWORD)).toBe(true);
    expect(row!.twoFactorFailedCount).toBe(0);
    // The same link still works once the code is there.
    const done = await redeem({ token, password: NEW_PASSWORD, twoFactorCode: totpNow(secret) });
    expect(done.status).toBe(200);
  });

  it('refuses a wrong code without spending the link, and the password stays', async () => {
    const { user, secret } = await protectedUser();
    const token = await requestToken();

    const bad = await redeem({ token, password: NEW_PASSWORD, twoFactorCode: wrongCode(secret) });

    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    const row = await UserModel.findById(user._id).select('+passwordHash');
    expect(await verifyPassword(row!.passwordHash!, PASSWORD)).toBe(true);
    expect(await PasswordResetTokenModel.countDocuments({ userId: user._id, usedAt: null })).toBe(
      1,
    );
    // This account's entry only: a refusal of the test before this one can land after the database
    // was cleaned (the audit log is written without being awaited) and look the same.
    const entry = await waitForAuditEntry({
      action: 'auth.password_reset',
      outcome: 'failure',
      actorUserId: user._id,
    });
    expect(entry.metadata).toEqual({ reason: 'wrong_code' });
  });

  it('locks the codes after the allowance of wrong ones: the link alone is no way round it', async () => {
    const { secret } = await protectedUser();
    const token = await requestToken();
    for (let i = 0; i < 5; i += 1) {
      const res = await redeem({ token, password: NEW_PASSWORD, twoFactorCode: wrongCode(secret) });
      expect(res.status).toBe(400);
    }

    const locked = await redeem({ token, password: NEW_PASSWORD, twoFactorCode: totpNow(secret) });

    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('does not spend the code on a password the rules refuse', async () => {
    const { user, secret } = await protectedUser();
    const token = await requestToken();

    const res = await redeem({
      token,
      password: `my-${EMAIL}-pass`,
      twoFactorCode: totpNow(secret),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const row = await UserModel.findById(user._id).select('+twoFactorLastStep');
    expect(row!.twoFactorLastStep).toBeUndefined();
  });

  it('does not ask an account without two-factor for a code, and ignores one', async () => {
    await makeUser();
    const token = await requestToken();

    const res = await redeem({ token, password: NEW_PASSWORD, twoFactorCode: '000000' });

    expect(res.status).toBe(200);
  });

  it('keeps the dead-link answer for a bad link, whatever the code is', async () => {
    await protectedUser();

    const res = await redeem({
      token: 'A'.repeat(43),
      password: NEW_PASSWORD,
      twoFactorCode: '123456',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_RESET_TOKEN');
  });
});
