import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { sha256Hex } from '../../../platform/crypto/random-token.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditEntry,
  ACCEPTED_LEGAL,
} from '../../../test/helpers.js';
import { EmailChangeUndoTokenModel } from '../../account/email-change/email-change-undo-token.model.js';
import { UserModel } from '../../users/user.model.js';
import { MAX_FAILED_LOGINS, toPublicUser } from '../auth.service.js';
import { PasswordResetTokenModel } from '../password-reset/password-reset-token.model.js';
import { EmailVerificationTokenModel } from './email-verification-token.model.js';
import {
  createEmailVerificationService,
  InvalidVerificationTokenError,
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
  vi.restoreAllMocks();
  mailer.clear();
  mailer.failWith(null);
});

const PASSWORD = 'correct horse battery staple';
const TOKEN_PATTERN = /token=([A-Za-z0-9_-]{43})/;
const TYPO = 'shalom@gmial.com';
const RIGHT = 'shalom@gmail.com';

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

/** Registers an account (unverified) and returns its session cookie, id and the emailed token. */
const registerUser = async (email: string) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const token = TOKEN_PATTERN.exec(mailer.sent.at(-1)?.text ?? '')?.[1];
  expect(token).toBeDefined();
  return { cookie: cookieHeader(res), token: token!, userId: res.body.user.id as string };
};

const correct = (cookie: string | null, body: unknown) => {
  const req = request(app).post('/api/auth/verify-email/address');
  return (cookie === null ? req : req.set('Cookie', cookie)).send(body as object);
};

const ask = (cookie: string, overrides: Record<string, unknown> = {}) =>
  correct(cookie, { email: RIGHT, currentPassword: PASSWORD, ...overrides });

const verifyWith = (cookie: string, token: string) =>
  request(app).post('/api/auth/verify-email').set('Cookie', cookie).send({ token });

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);

/**
 * Changes the account at the moment the correction's own write is about to run - after the route has
 * read and checked it, which is the window a second request or a second tab can hit.
 */
const changeBeforeTheWrite = (userId: string, change: Record<string, unknown>) => {
  const original = UserModel.updateOne.bind(UserModel) as unknown as (
    ...args: unknown[]
  ) => PromiseLike<unknown>;
  let done = false;
  vi.spyOn(UserModel, 'updateOne').mockImplementation(((...args: unknown[]) => {
    // The correction's own write is the one that sets the address.
    const update = args[1] as { $set?: Record<string, unknown> } | undefined;
    if (done || update?.$set?.['email'] === undefined) return original(...args);
    done = true;
    return original({ _id: userId }, { $set: change }).then(() => original(...args));
  }) as never);
};

const stored = (id: string) => UserModel.findById(id).select('+passwordHash +failedLoginCount');

describe('POST /api/auth/verify-email/address', () => {
  it('moves the address, mails a fresh link to the NEW one, and keeps the person signed in', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    mailer.clear();

    const res = await ask(cookie);

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: userId, email: RIGHT, emailVerified: false });
    expect((await stored(userId))!.email).toBe(RIGHT);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.to).toBe(RIGHT);
    expect(mailer.sent[0]!.text).toMatch(/verify-email\?token=/);
    // No sessions end: the same cookie still works, and the account is still unverified.
    const after = await me(cookie);
    expect(after.status).toBe(200);
    expect(after.body.user).toMatchObject({ email: RIGHT, emailVerified: false });
    // This account's entry only: the previous test's write can land after its cleanup.
    const entry = await waitForAuditEntry({
      action: 'auth.email_corrected',
      outcome: 'success',
      actorUserId: userId,
    });
    expect(entry.metadata).toMatchObject({ from: TYPO, to: RIGHT });
  });

  it('kills the link that went to the wrong address, and the new link verifies the new one', async () => {
    const { cookie, token: oldToken, userId } = await registerUser(TYPO);
    mailer.clear();
    await ask(cookie);
    const newToken = TOKEN_PATTERN.exec(mailer.sent.at(-1)?.text ?? '')?.[1];
    expect(newToken).toBeDefined();

    // Only the newest link exists, and it was issued for the new address.
    const rows = await EmailVerificationTokenModel.find({ userId });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(RIGHT);

    const old = await verifyWith(cookie, oldToken);
    expect(old.status).toBe(400);
    expect(old.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
    expect((await stored(userId))!.emailVerified).toBe(false);

    const fresh = await verifyWith(cookie, newToken!);
    expect(fresh.status).toBe(200);
    expect(fresh.body.user).toMatchObject({ email: RIGHT, emailVerified: true });
  });

  it('removes a password-reset link asked for under the wrong address', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    await PasswordResetTokenModel.create({
      userId,
      tokenHash: sha256Hex('r'.repeat(43)),
      email: TYPO,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    await ask(cookie);

    expect(await PasswordResetTokenModel.countDocuments({ userId })).toBe(0);
  });

  it('answers 200 and still moves the address when the mail cannot be sent', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    mailer.clear();
    mailer.failWith(new Error('smtp down'));

    const res = await ask(cookie);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(RIGHT);
    expect((await stored(userId))!.email).toBe(RIGHT);
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses an account that is already verified: that one changes its address from the account page', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });

    const res = await ask(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_VERIFIED');
    expect((await stored(userId))!.email).toBe(TYPO);
    expect(mailer.sent).toHaveLength(1); // only the registration mail
    await waitForAuditEntry({
      action: 'auth.email_corrected',
      outcome: 'failure',
      'metadata.reason': 'already_verified',
    });
  });

  it('counts a wrong password on the login lock, and changes and sends nothing', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    mailer.clear();

    const res = await ask(cookie, { currentPassword: 'not the password' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    const user = await stored(userId);
    expect(user!.email).toBe(TYPO);
    expect(user!.failedLoginCount).toBe(1);
    expect(mailer.sent).toHaveLength(0);
  });

  it('locks the account after too many wrong passwords - the right one included', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await ask(cookie, { currentPassword: 'not the password' });
    }

    const res = await ask(cookie);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await stored(userId))!.email).toBe(TYPO);
  });

  it('checks no more guesses than the lock allows, however many arrive at once', async () => {
    const { cookie } = await registerUser(TYPO);

    const results = await Promise.all(
      Array.from({ length: MAX_FAILED_LOGINS + 6 }, () =>
        ask(cookie, { currentPassword: 'not the password' }),
      ),
    );

    expect(results.filter((r) => r.status === 400)).toHaveLength(MAX_FAILED_LOGINS);
    expect(results.filter((r) => r.status === 429)).toHaveLength(6);
  });

  it('refuses the address the account already has', async () => {
    const { cookie, userId } = await registerUser(TYPO);

    const res = await ask(cookie, { email: TYPO });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await stored(userId))!.email).toBe(TYPO);
  });

  it('refuses an address that belongs to another account, like registering with it', async () => {
    await registerUser(RIGHT);
    const { cookie, userId } = await registerUser(TYPO);
    mailer.clear();

    const res = await ask(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect((await stored(userId))!.email).toBe(TYPO);
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses an address held for its owner’s "this was not me" link: no inbox is proved here', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    await EmailChangeUndoTokenModel.create({
      userId: new Types.ObjectId(),
      tokenHash: sha256Hex('h'.repeat(43)),
      restoreEmail: RIGHT,
      hadGoogle: false,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    const res = await ask(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect((await stored(userId))!.email).toBe(TYPO);
    await waitForAuditEntry({
      action: 'auth.email_corrected',
      outcome: 'failure',
      'metadata.reason': 'email_held_for_undo',
    });
  });

  it('lets only one of two accounts that ask for the same address at once have it', async () => {
    const a = await registerUser('first@gmial.com');
    const b = await registerUser('second@gmial.com');

    const [resA, resB] = await Promise.all([ask(a.cookie), ask(b.cookie)]);

    expect([resA.status, resB.status].sort()).toEqual([200, 409]);
    expect(await UserModel.countDocuments({ email: RIGHT })).toBe(1);
  });

  it('refuses an unverified account with two-factor on: a code would be owed that this asks for nowhere', async () => {
    const { cookie, userId } = await registerUser(TYPO);
    await UserModel.updateOne({ _id: userId }, { $set: { twoFactorEnabled: true } });

    const res = await ask(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect((await stored(userId))!.email).toBe(TYPO);
  });

  it('is closed to someone with no session, and to a suspended account', async () => {
    expect((await correct(null, { email: RIGHT, currentPassword: PASSWORD })).status).toBe(401);

    const { cookie, userId } = await registerUser(TYPO);
    await UserModel.updateOne({ _id: userId }, { $set: { status: 'suspended' } });
    const res = await ask(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect((await stored(userId))!.email).toBe(TYPO);
  });

  it('rejects a malformed body, an extra field and a non-JSON request', async () => {
    const { cookie, userId } = await registerUser(TYPO);

    for (const body of [
      {},
      { email: RIGHT },
      { currentPassword: PASSWORD },
      { email: 'not-an-email', currentPassword: PASSWORD },
      { email: RIGHT, currentPassword: '' },
      { email: RIGHT, currentPassword: PASSWORD, twoFactorCode: '123456' },
      { email: RIGHT, currentPassword: PASSWORD, emailVerified: true },
    ]) {
      const res = await correct(cookie, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const form = await request(app)
      .post('/api/auth/verify-email/address')
      .set('Cookie', cookie)
      .type('form')
      .send({ email: RIGHT, currentPassword: PASSWORD });
    expect(form.status).toBeGreaterThanOrEqual(400);
    expect((await stored(userId))!.email).toBe(TYPO);
  });

  it.each([
    ['verified', { emailVerified: true }],
    ['suspended', { status: 'suspended' }],
    ['given another address', { email: 'moved@gmial.com' }],
    ['given two-factor', { twoFactorEnabled: true }],
    ['given another password', { passwordHash: 'a-hash-of-another-password' }],
  ])(
    'says the account changed, and moves nothing, when it was %s under the request',
    async (_what, change) => {
      const { cookie, userId } = await registerUser(TYPO);
      mailer.clear();
      const tokensBefore = await EmailVerificationTokenModel.countDocuments({ userId });
      changeBeforeTheWrite(userId, change);

      const res = await ask(cookie);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
      expect(await UserModel.countDocuments({ email: RIGHT })).toBe(0);
      expect(mailer.sent).toHaveLength(0);
      expect(await EmailVerificationTokenModel.countDocuments({ userId })).toBe(tokensBefore);
      await waitForAuditEntry({
        action: 'auth.email_corrected',
        outcome: 'failure',
        'metadata.reason': 'changed_meanwhile',
      });
    },
  );

  it('leaves one working link for the final address when the same account corrects twice at once', async () => {
    const { cookie, userId } = await registerUser(TYPO);

    const results = await Promise.all([
      ask(cookie, { email: 'one@gmail.com' }),
      ask(cookie, { email: 'two@gmail.com' }),
    ]);

    // Either both went through one after the other, or the second found the account moved.
    for (const res of results) expect([200, 409]).toContain(res.status);
    expect(results.some((res) => res.status === 200)).toBe(true);
    const finalEmail = (await stored(userId))!.email;
    expect(['one@gmail.com', 'two@gmail.com']).toContain(finalEmail);
    expect(await EmailVerificationTokenModel.countDocuments({ userId, email: finalEmail })).toBe(1);
  });

  it('forgives earlier wrong passwords once the right one is given', async () => {
    const { cookie, userId } = await registerUser(TYPO);

    await ask(cookie, { currentPassword: 'not the password' });
    expect((await stored(userId))!.failedLoginCount).toBe(1);
    const res = await ask(cookie);

    expect(res.status).toBe(200);
    expect((await stored(userId))!.failedLoginCount).toBe(0);
  });

  it('shares its lock with the login page, in both directions', async () => {
    const first = await registerUser(TYPO);
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await ask(first.cookie, { currentPassword: 'not the password' });
    }
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: TYPO, password: PASSWORD });
    expect(login.status).toBe(429);
    expect(login.body.error.code).toBe('ACCOUNT_LOCKED');

    const second = await registerUser('other@gmial.com');
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'other@gmial.com', password: 'not the password' });
    }
    const res = await ask(second.cookie);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('normalises the new address like registration does', async () => {
    const { cookie, userId } = await registerUser(TYPO);

    const res = await ask(cookie, { email: '  Shalom@GMAIL.com ' });

    expect(res.status).toBe(200);
    expect((await stored(userId))!.email).toBe(RIGHT);
  });
});

describe('redeeming a verification link while the address is corrected', () => {
  it('never verifies an address the link was not sent to', async () => {
    const { token, userId } = await registerUser(TYPO);
    const service = createEmailVerificationService({
      env,
      logger: createTestLogger(env),
      mailer: createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL }),
    });
    const meta = { ip: '127.0.0.1', userAgent: 'test' };
    // What `requireAuth` handed the route: the account as it was when the request began.
    const snapshot = toPublicUser((await stored(userId))!);

    // The correction lands after the request read the account but before the write of `verify`.
    await UserModel.updateOne({ _id: userId }, { $set: { email: RIGHT } });

    await expect(service.verify(snapshot, token, meta)).rejects.toBeInstanceOf(
      InvalidVerificationTokenError,
    );
    expect((await stored(userId))!.emailVerified).toBe(false);
    await waitForAuditEntry({
      action: 'auth.email_verified',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });
});
