import { pino } from 'pino';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
  ACCEPTED_LEGAL,
} from '../../../test/helpers.js';
import { UserModel } from '../../users/user.model.js';
import { hashPassword } from '../password/password.js';
import { EmailVerificationTokenModel } from './email-verification-token.model.js';
import {
  EMAIL_VERIFICATION_TTL_HOURS,
  RESEND_COOLDOWN_SECONDS,
} from './email-verification.service.js';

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
  mailer.clear();
  mailer.failWith(null);
});

const PASSWORD = 'correct horse battery staple';
const TOKEN_PATTERN = /token=([A-Za-z0-9_-]{43})/;

/** The `Cookie` header a browser would send back after this response. */
const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

/** Register a fresh account and return its session cookie plus the emailed token. */
const registerUser = async (email: string, displayName = 'Shalom') => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName, legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const token = TOKEN_PATTERN.exec(mailer.sent.at(-1)?.text ?? '')?.[1];
  expect(token).toBeDefined();
  return { cookie: cookieHeader(res), token: token!, userId: res.body.user.id as string };
};

const verify = (cookie: string | null, body: unknown) => {
  const req = request(app).post('/api/auth/verify-email');
  return (cookie === null ? req : req.set('Cookie', cookie)).send(body as object);
};

const resend = (cookie: string, body: unknown = {}) =>
  request(app)
    .post('/api/auth/verify-email/send')
    .set('Cookie', cookie)
    .send(body as object);

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);

const isVerified = async (email: string): Promise<boolean> =>
  (await UserModel.findOne({ email }))?.emailVerified ?? false;

/** Pretend the latest link for this user was issued `seconds` ago. Bypasses Mongoose timestamps. */
const backdateLatestToken = async (userId: string, seconds: number) => {
  const latest = await EmailVerificationTokenModel.findOne({ userId }).sort({ createdAt: -1 });
  expect(latest).not.toBeNull();
  await EmailVerificationTokenModel.collection.updateOne(
    { _id: latest!._id },
    { $set: { createdAt: new Date(Date.now() - seconds * 1000) } },
  );
};

describe('registration sends a verification email', () => {
  it('emails a single-use link to the new address, storing only its hash', async () => {
    const { token, userId } = await registerUser('shalom@example.com');

    expect(mailer.sent).toHaveLength(1);
    const email = mailer.sent[0]!;
    expect(email.to).toBe('shalom@example.com');
    expect(email.subject).toBe('אימות כתובת האימייל שלך');
    expect(email.text).toContain(`http://localhost:5173/verify-email?token=${token}`);
    expect(email.html).toContain(`href="http://localhost:5173/verify-email?token=${token}"`);

    const rows = await EmailVerificationTokenModel.find({ userId });
    expect(rows).toHaveLength(1);
    const row = rows[0]!;
    expect(row.tokenHash).not.toBe(token);
    expect(row.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.email).toBe('shalom@example.com');
    expect(row.usedAt).toBeFalsy();

    const ttlMs = EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000;
    expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now() + ttlMs - 5_000);
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + ttlMs);

    expect(await isVerified('shalom@example.com')).toBe(false);
    await waitForAuditCount({ action: 'auth.email_verification_sent', actorUserId: userId }, 1);
  });

  it('escapes the display name inside the HTML body', async () => {
    await registerUser('shalom@example.com', '<b>Shalom</b> & "co"');

    const html = mailer.sent[0]!.html ?? '';
    expect(html).toContain('&lt;b&gt;Shalom&lt;/b&gt; &amp; &quot;co&quot;');
    expect(html).not.toContain('<b>Shalom</b>');
  });

  it('still creates the account and the session when the email cannot be sent', async () => {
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

    const res = await request(fragileApp).post('/api/auth/register').send({
      email: 'shalom@example.com',
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });

    expect(res.status).toBe(201);
    expect(res.body.user.emailVerified).toBe(false);
    expect(failingMailer.sent).toHaveLength(0);
    expect(await UserModel.countDocuments({ email: 'shalom@example.com' })).toBe(1);

    const meRes = await request(fragileApp).get('/api/auth/me').set('Cookie', cookieHeader(res));
    expect(meRes.status).toBe(200);

    expect(lines.some((line) => line.includes('Failed to send the verification email'))).toBe(true);
    expect(lines.join('\n')).not.toContain('token=');
  });
});

describe('POST /api/auth/verify-email', () => {
  it('verifies the signed-in user with the link they were sent', async () => {
    const { cookie, token, userId } = await registerUser('shalom@example.com');

    const res = await verify(cookie, { token });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'shalom@example.com', emailVerified: true });
    expect(await isVerified('shalom@example.com')).toBe(true);
    expect((await me(cookie)).body.user.emailVerified).toBe(true);

    // A verified account keeps no links around.
    expect(await EmailVerificationTokenModel.countDocuments({ userId })).toBe(0);
    await waitForAuditCount(
      { action: 'auth.email_verified', outcome: 'success', actorUserId: userId },
      1,
    );
  });

  it('rejects the same link a second time', async () => {
    const { cookie, token } = await registerUser('shalom@example.com');
    expect((await verify(cookie, { token })).status).toBe(200);

    const again = await verify(cookie, { token });

    // The account is verified now, so the answer is "already verified" - never a hint about the token.
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('EMAIL_ALREADY_VERIFIED');
  });

  it('lets exactly one of two concurrent redemptions succeed', async () => {
    const { cookie, token } = await registerUser('shalom@example.com');

    const results = await Promise.all([verify(cookie, { token }), verify(cookie, { token })]);
    const statuses = results.map((r) => r.status).sort();

    // The loser sees "invalid token" - or "already verified" if the winner
    // finished before the loser's session was even loaded. Never two successes.
    expect(statuses[0]).toBe(200);
    expect([400, 409]).toContain(statuses[1]);
    expect(await isVerified('shalom@example.com')).toBe(true);
  });

  it('rejects an expired link', async () => {
    const { cookie, token, userId } = await registerUser('shalom@example.com');
    await EmailVerificationTokenModel.updateOne(
      { userId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const res = await verify(cookie, { token });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
    expect(await isVerified('shalom@example.com')).toBe(false);

    const failure = await waitForAuditEntry({
      action: 'auth.email_verified',
      outcome: 'failure',
    });
    expect(failure?.metadata).toMatchObject({ reason: 'expired' });
  });

  it('rejects a well-formed token that was never issued, with the same error', async () => {
    const { cookie, token } = await registerUser('shalom@example.com');
    const tampered = (token[0] === 'A' ? 'B' : 'A') + token.slice(1);

    const res = await verify(cookie, { token: tampered });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
    expect(await isVerified('shalom@example.com')).toBe(false);
  });

  it('rejects malformed bodies before touching the database', async () => {
    const { cookie, token } = await registerUser('shalom@example.com');

    const bodies: unknown[] = [
      {},
      { token: '' },
      { token: token.slice(1) },
      { token: `${token}A` },
      { token: token.slice(0, 42) + '+' },
      { token: token.slice(0, 42) + '/' },
      { token: token.slice(0, 42) + '=' },
      { token: 42 },
      { token, extra: true },
      [token],
    ];
    for (const body of bodies) {
      const res = await verify(cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code, JSON.stringify(body)).toBe('VALIDATION_ERROR');
    }

    const notJson = await request(app)
      .post('/api/auth/verify-email')
      .set('Cookie', cookie)
      .set('Content-Type', 'text/plain')
      .send(`token=${token}`);
    expect(notJson.status).toBe(415);

    expect(await isVerified('shalom@example.com')).toBe(false);
  });

  it("refuses to verify with another account's link, and keeps that link valid for its owner", async () => {
    const alice = await registerUser('alice@example.com', 'Alice');
    const bob = await registerUser('bob@example.com', 'Bob');

    const res = await verify(bob.cookie, { token: alice.token });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
    expect(await isVerified('alice@example.com')).toBe(false);
    expect(await isVerified('bob@example.com')).toBe(false);

    const failure = await waitForAuditEntry({
      action: 'auth.email_verified',
      outcome: 'failure',
    });
    expect(failure?.metadata).toMatchObject({ reason: 'wrong_user' });
    expect(failure?.actorUserId?.toString()).toBe(bob.userId);

    // The attempt did not burn Alice's link.
    expect((await verify(alice.cookie, { token: alice.token })).status).toBe(200);
    expect(await isVerified('alice@example.com')).toBe(true);
  });

  it('rejects a link issued for a different address than the account now has', async () => {
    const { cookie, token, userId } = await registerUser('shalom@example.com');
    await EmailVerificationTokenModel.updateOne({ userId }, { $set: { email: 'old@example.com' } });

    const res = await verify(cookie, { token });

    expect(res.status).toBe(400);
    expect(await isVerified('shalom@example.com')).toBe(false);
  });

  it('requires a signed-in user', async () => {
    const { token } = await registerUser('shalom@example.com');

    expect((await verify(null, { token })).status).toBe(401);
    expect((await verify('at=not-a-real-token', { token })).status).toBe(401);
    expect(await isVerified('shalom@example.com')).toBe(false);
  });

  it('answers "already verified" for an account that is, whatever the token', async () => {
    const { cookie, token } = await registerUser('shalom@example.com');
    expect((await verify(cookie, { token })).status).toBe(200);

    const res = await verify(cookie, { token: 'A'.repeat(43) });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_VERIFIED');
  });
});

describe('POST /api/auth/verify-email/send', () => {
  it('issues a new link, which replaces the old one', async () => {
    const { cookie, token: first, userId } = await registerUser('shalom@example.com');
    await backdateLatestToken(userId, RESEND_COOLDOWN_SECONDS + 1);

    const res = await resend(cookie);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true });
    expect(mailer.sent).toHaveLength(2);
    const second = TOKEN_PATTERN.exec(mailer.sent[1]!.text)?.[1];
    expect(second).toBeDefined();
    expect(second).not.toBe(first);
    expect(await EmailVerificationTokenModel.countDocuments({ userId })).toBe(1);

    expect((await verify(cookie, { token: first })).status).toBe(400);
    expect((await verify(cookie, { token: second })).status).toBe(200);
  });

  it('enforces a cooldown between emails', async () => {
    const { cookie, userId } = await registerUser('shalom@example.com');

    const tooSoon = await resend(cookie);

    expect(tooSoon.status).toBe(429);
    expect(tooSoon.body.error.code).toBe('VERIFICATION_COOLDOWN');
    expect(mailer.sent).toHaveLength(1);

    // Just inside the window: still refused. Just outside: allowed.
    await backdateLatestToken(userId, RESEND_COOLDOWN_SECONDS - 5);
    expect((await resend(cookie)).status).toBe(429);
    await backdateLatestToken(userId, RESEND_COOLDOWN_SECONDS + 1);
    expect((await resend(cookie)).status).toBe(202);
    expect(mailer.sent).toHaveLength(2);
  });

  it('refuses for an account that is already verified', async () => {
    const { cookie, token, userId } = await registerUser('shalom@example.com');
    expect((await verify(cookie, { token })).status).toBe(200);
    mailer.clear();

    const res = await resend(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_VERIFIED');
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailVerificationTokenModel.countDocuments({ userId })).toBe(0);
  });

  it('refuses for an account created verified (e.g. via Google)', async () => {
    await UserModel.create({
      email: 'shalom@example.com',
      displayName: 'Shalom',
      passwordHash: await hashPassword(PASSWORD),
      emailVerified: true,
    });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'shalom@example.com', password: PASSWORD });
    expect(login.status).toBe(200);

    const res = await resend(cookieHeader(login));

    expect(res.status).toBe(409);
    expect(mailer.sent).toHaveLength(0);
  });

  it('rejects unexpected input and non-JSON bodies', async () => {
    const { cookie, userId } = await registerUser('shalom@example.com');
    await backdateLatestToken(userId, RESEND_COOLDOWN_SECONDS + 1);

    expect((await resend(cookie, { email: 'other@example.com' })).status).toBe(400);
    const notJson = await request(app)
      .post('/api/auth/verify-email/send')
      .set('Cookie', cookie)
      .set('Content-Type', 'text/plain')
      .send('');
    expect(notJson.status).toBe(415);
    expect(mailer.sent).toHaveLength(1);
  });

  it('requires a signed-in user', async () => {
    const res = await request(app).post('/api/auth/verify-email/send').send({});
    expect(res.status).toBe(401);
    expect(mailer.sent).toHaveLength(0);
  });

  it('reports a provider failure instead of pretending the email went out', async () => {
    const { cookie, userId } = await registerUser('shalom@example.com');
    await backdateLatestToken(userId, RESEND_COOLDOWN_SECONDS + 1);
    mailer.failWith(new Error('mail provider down'));

    const res = await resend(cookie);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
  });
});
