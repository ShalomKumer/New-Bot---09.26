import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createLogger } from '../../../platform/logger.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer, type OutgoingEmail } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  forgetUsedCodes,
  giveBackupCodesTo,
  lockAccountBeforeNextClaim,
  totpNow,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { createAuthService, MAX_FAILED_LOGINS } from '../../auth/auth.service.js';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { EmailVerificationTokenModel } from '../../auth/email-verification/email-verification-token.model.js';
import { hashPassword } from '../../auth/password/password.js';
import { PasswordResetTokenModel } from '../../auth/password-reset/password-reset-token.model.js';
import { createTwoFactorService } from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import { createEmailChangeService, EMAIL_CHANGE_COOLDOWN_SECONDS } from './email-change.service.js';
import { EmailChangeTokenModel } from './email-change-token.model.js';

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
const PASSWORD_HASH = await hashPassword(PASSWORD);
const EMAIL = 'shalom@example.com';
const NEW_EMAIL = 'new.shalom@example.com';
const TOKEN_PATTERN = /account\/confirm-email\?token=([A-Za-z0-9_-]{43})/;

const makeUser = (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: EMAIL,
    displayName: 'Shalom',
    passwordHash: PASSWORD_HASH,
    emailVerified: true,
    ...overrides,
  });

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
const signIn = () => signInAs(EMAIL);

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);
const account = (cookie: string) => request(app).get('/api/account').set('Cookie', cookie);

const ask = (cookie: string, body: unknown) =>
  request(app)
    .post('/api/account/email')
    .set('Cookie', cookie)
    .send(body as object);
const askFor = (cookie: string, extra: Record<string, unknown> = {}) =>
  ask(cookie, { newEmail: NEW_EMAIL, currentPassword: PASSWORD, ...extra });
const confirm = (cookie: string, token: string) =>
  request(app).post('/api/account/email/confirm').set('Cookie', cookie).send({ token });

/** The one email sent to `to`, and the token inside its link. */
const mailTo = (to: string): OutgoingEmail => {
  const found = mailer.sent.filter((email) => email.to === to);
  expect(found).toHaveLength(1);
  return found[0]!;
};
const tokenIn = (email: OutgoingEmail): string => {
  const match = TOKEN_PATTERN.exec(email.text);
  expect(match).not.toBeNull();
  return match![1]!;
};

/** Asks for the change and returns the token that went to the new address. */
const askAndRead = async (cookie: string, to = NEW_EMAIL): Promise<string> => {
  const res = await askFor(cookie, { newEmail: to });
  expect(res.status).toBe(200);
  return tokenIn(mailTo(to));
};

/** Lets the cooldown go by without waiting for it. */
const skipCooldown = () =>
  UserModel.updateOne(
    { email: EMAIL },
    {
      $set: {
        emailChangeSentAt: new Date(Date.now() - (EMAIL_CHANGE_COOLDOWN_SECONDS + 1) * 1000),
      },
    },
  );

const stored = () =>
  UserModel.findOne({ email: EMAIL }).select('+passwordHash +emailChangeSentAt +failedLoginCount');

describe('POST /api/account/email', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .post('/api/account/email')
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    expect(res.status).toBe(401);
    expect(mailer.sent).toHaveLength(0);
  });

  it('is closed to an account whose email is not verified', async () => {
    await makeUser({ emailVerified: false });
    const res = await askFor(await signIn());
    expect(res.status).toBe(403);
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses a body that is not what the form sends', async () => {
    await makeUser();
    const cookie = await signIn();
    for (const body of [
      {},
      { newEmail: NEW_EMAIL },
      { currentPassword: PASSWORD },
      { newEmail: 'not-an-email', currentPassword: PASSWORD },
      { newEmail: `${'a'.repeat(250)}@example.com`, currentPassword: PASSWORD },
      { newEmail: NEW_EMAIL, currentPassword: '' },
      { newEmail: NEW_EMAIL, currentPassword: PASSWORD, extra: 1 },
      { newEmail: NEW_EMAIL, currentPassword: PASSWORD, twoFactorCode: 'x' },
    ]) {
      const res = await ask(cookie, body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
  });

  it('refuses a body that is not JSON', async () => {
    await makeUser();
    const res = await request(app)
      .post('/api/account/email')
      .set('Cookie', await signIn())
      .set('Content-Type', 'text/plain')
      .send('newEmail=x');
    expect(res.status).toBe(415);
  });

  it('emails a link to the NEW address only, and changes nothing yet', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await askFor(cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ pendingEmail: NEW_EMAIL });
    expect(res.headers['set-cookie']).toBeUndefined();

    // One mail, to the new address, with a link to our own web app - and not a word of the old one.
    expect(mailer.sent).toHaveLength(1);
    const email = mailTo(NEW_EMAIL);
    expect(email.text).toContain('http://localhost:5173/account/confirm-email?token=');
    expect(email.html).toContain('href="http://localhost:5173/account/confirm-email?token=');
    expect(email.text).not.toContain(EMAIL);
    expect(email.html).not.toContain(EMAIL);
    // Nor the account's name: free text that anyone with an account could have mailed to a stranger.
    expect(email.text).not.toContain('Shalom');
    expect(email.html).not.toContain('Shalom');

    // The account is the same, this session works, and only the token's hash is stored.
    const user = await stored();
    expect(user!.email).toBe(EMAIL);
    expect(user!.sessionVersion).toBe(0);
    expect((await me(cookie)).status).toBe(200);
    const token = tokenIn(email);
    const rows = await EmailChangeTokenModel.find();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.tokenHash).not.toBe(token);
    expect(rows[0]!.newEmail).toBe(NEW_EMAIL);
    expect(rows[0]!.fromEmail).toBe(EMAIL);
    expect(JSON.stringify(rows[0])).not.toContain(token);
    expect(rows[0]!.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(60 * 60 * 1000);
    expect(rows[0]!.expiresAt.getTime() - Date.now()).toBeGreaterThan(59 * 60 * 1000);
    await waitForAuditEntry({ action: 'account.email_change_request', outcome: 'success' });
  });

  it('reads the address the way registration does: trimmed and in lower case', async () => {
    await makeUser();
    const res = await askFor(await signIn(), { newEmail: `  New.Shalom@Example.COM ` });
    expect(res.status).toBe(200);
    expect(res.body.pendingEmail).toBe(NEW_EMAIL);
    expect(mailTo(NEW_EMAIL)).toBeDefined();
  });

  it('shows the pending address on the account page until it is confirmed', async () => {
    await makeUser();
    const cookie = await signIn();
    expect((await account(cookie)).body.pendingEmail).toBeNull();

    await askFor(cookie);
    expect((await account(cookie)).body.pendingEmail).toBe(NEW_EMAIL);

    // A link that has expired is not "waiting" any more.
    await EmailChangeTokenModel.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    expect((await account(cookie)).body.pendingEmail).toBeNull();
  });

  it('counts a wrong password on the login lock, and sends nothing', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await askFor(cookie, { currentPassword: 'not the password' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    expect((await stored())!.failedLoginCount).toBe(1);
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
    await waitForAuditEntry({
      action: 'account.email_change_request',
      outcome: 'failure',
      'metadata.reason': 'wrong_password',
    });
  });

  it('locks the account after too many wrong passwords - the right one included', async () => {
    await makeUser();
    const cookie = await signIn();
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      await askFor(cookie, { currentPassword: 'not the password' });
    }

    const res = await askFor(cookie);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(mailer.sent).toHaveLength(0);
  });

  it('checks no more guesses than the lock allows, however many arrive at once', async () => {
    await makeUser();
    const cookie = await signIn();

    const results = await Promise.all(
      Array.from({ length: MAX_FAILED_LOGINS + 7 }, () =>
        askFor(cookie, { currentPassword: 'not the password' }),
      ),
    );

    const checked = results.filter((r) => r.status === 400);
    expect(checked).toHaveLength(MAX_FAILED_LOGINS);
    expect(results.filter((r) => r.status === 429)).toHaveLength(7);
    expect(mailer.sent).toHaveLength(0);
  });

  it('says the account changed - not "wait a minute" - when it moved under the request', async () => {
    await makeUser();
    const cookie = await signIn();
    // Between the password check and the claim, another tab ends the sessions (a reset, a sign-out).
    const original = UserModel.findOneAndUpdate.bind(UserModel) as unknown as (
      ...args: unknown[]
    ) => unknown;
    let calls = 0;
    vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementation(((...args: unknown[]) => {
      calls += 1;
      if (calls !== 2) return original(...args);
      return UserModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } }).then(() =>
        original(...args),
      );
    }) as never);

    const res = await askFor(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
    await waitForAuditEntry({
      action: 'account.email_change_request',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });

  it('claims the attempt before the password is looked at', async () => {
    await makeUser();
    const cookie = await signIn();
    // Guesses in flight lock the account between this request's read and its claim.
    lockAccountBeforeNextClaim(EMAIL);

    const res = await askFor(cookie);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
  });

  it('is not for an account that signs in with Google only: it adds a password first', async () => {
    await UserModel.create({
      email: EMAIL,
      displayName: 'Shalom',
      googleId: 'google-sub-1',
      emailVerified: true,
    });
    // No password to sign in with: a session straight from the service, as Google would give it.
    const user = await UserModel.findOne({ email: EMAIL });
    const tokens = await createAuthService({ env, logger: createLogger(env) }).issueSession(user!, {
      ip: '127.0.0.1',
      userAgent: 'test',
    });
    const cookie = `at=${tokens.accessToken}`;

    const res = await ask(cookie, { newEmail: NEW_EMAIL, currentPassword: 'anything at all' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_PASSWORD');
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses the address the account has already', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await askFor(cookie, { newEmail: EMAIL.toUpperCase() });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(res.body)).toContain('newEmail');
    expect(mailer.sent).toHaveLength(0);
    // The password was right: the guesses before it are forgiven.
    expect((await stored())!.failedLoginCount).toBe(0);
  });

  it("refuses an address that is another account's, whatever its case", async () => {
    await makeUser();
    await UserModel.create({
      email: NEW_EMAIL,
      displayName: 'Other',
      passwordHash: PASSWORD_HASH,
    });
    const cookie = await signIn();

    const res = await askFor(cookie, { newEmail: NEW_EMAIL.toUpperCase() });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
  });

  it('makes the person wait a minute before asking again, and then only the newest link works', async () => {
    await makeUser();
    const cookie = await signIn();
    const first = await askAndRead(cookie);

    const again = await askFor(cookie, { newEmail: 'another@example.com' });

    expect(again.status).toBe(429);
    expect(again.body.error.code).toBe('EMAIL_CHANGE_COOLDOWN');
    expect(mailer.sent).toHaveLength(1);

    await skipCooldown();
    mailer.clear();
    const second = await askAndRead(cookie, 'another@example.com');
    expect(await EmailChangeTokenModel.countDocuments()).toBe(1);

    // The first link is dead the moment a newer one is out.
    expect((await confirm(cookie, first)).status).toBe(400);
    expect((await confirm(cookie, second)).status).toBe(200);
  });

  it('lets only one of two requests at the same moment send a mail', async () => {
    await makeUser();
    const cookie = await signIn();

    const results = await Promise.all([
      askFor(cookie, { newEmail: 'one@example.com' }),
      askFor(cookie, { newEmail: 'two@example.com' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    expect(mailer.sent).toHaveLength(1);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(1);
  });

  it('keeps nothing when the mail cannot be sent - and the person can ask again at once', async () => {
    await makeUser();
    const cookie = await signIn();
    mailer.failWith(new Error('smtp down'));

    const failed = await askFor(cookie);

    expect(failed.status).toBe(503);
    expect(failed.body.error.code).toBe('EMAIL_NOT_SENT');
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
    expect((await stored())!.emailChangeSentAt).toBeUndefined();

    mailer.failWith(null);
    expect((await askFor(cookie)).status).toBe(200);
    expect(mailer.sent).toHaveLength(1);
  });

  it('answers with the real reason, and still frees the person, when the undo itself fails', async () => {
    await makeUser();
    const cookie = await signIn();
    mailer.failWith(new Error('smtp down'));
    vi.spyOn(EmailChangeTokenModel, 'deleteOne').mockRejectedValueOnce(new Error('db hiccup'));

    const res = await askFor(cookie);

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('EMAIL_NOT_SENT');
    // The claim is given back before anything that could fail, so the person is not locked out.
    expect((await stored())!.emailChangeSentAt).toBeUndefined();
    mailer.failWith(null);
    expect((await askFor(cookie)).status).toBe(200);
  });

  it('writes the request to the audit log without the token or the password', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    const entry = await waitForAuditEntry({
      action: 'account.email_change_request',
      outcome: 'success',
    });
    const text = JSON.stringify(entry.toObject());
    expect(text).not.toContain(token);
    expect(text).not.toContain(PASSWORD);
  });
});

describe('POST /api/account/email - with two-factor on', () => {
  const setup = async () => {
    const user = await makeUser();
    const secret = await enableTwoFactorFor(user._id, env);
    return { user, secret, cookie: await signInWithTwoFactor(secret) };
  };

  /** A password login on such an account ends at the challenge: sign in the way the browser does. */
  const signInWithTwoFactor = async (secret: string) => {
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(login.body.twoFactorRequired).toBe(true);
    const done = await request(app)
      .post('/api/auth/2fa')
      .set('Cookie', cookieHeader(login))
      .send({ code: totpNow(secret) });
    expect(done.status).toBe(200);
    return cookieHeader(done);
  };

  it('asks for the code before anything is counted or sent', async () => {
    const { cookie } = await setup();

    const res = await askFor(cookie);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');
    expect((await stored())!.failedLoginCount).toBe(0);
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses a wrong code', async () => {
    const { cookie, secret } = await setup();
    const wrong = totpNow(secret) === '000000' ? '111111' : '000000';

    const res = await askFor(cookie, { twoFactorCode: wrong });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
  });

  it('accepts the code of the app, and a code is good once', async () => {
    const { user, cookie, secret } = await setup();
    await forgetUsedCodes(user._id);
    const code = totpNow(secret);

    expect((await askFor(cookie, { twoFactorCode: code })).status).toBe(200);
    expect(mailer.sent).toHaveLength(1);

    // The same code again, even once the cooldown is over: spent.
    await skipCooldown();
    const replay = await askFor(cookie, { twoFactorCode: code });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(mailer.sent).toHaveLength(1);
  });

  it('accepts a backup code, once', async () => {
    const { user, cookie } = await setup();
    const [code] = await giveBackupCodesTo(user._id, env);

    expect((await askFor(cookie, { twoFactorCode: code! })).status).toBe(200);

    await skipCooldown();
    const again = await askFor(cookie, { twoFactorCode: code! });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
  });

  it('spends no code on a request that cannot go through', async () => {
    const { user, cookie, secret } = await setup();
    await forgetUsedCodes(user._id);
    const code = totpNow(secret);

    // The address is the account's own: refused before the code is looked at...
    const same = await askFor(cookie, { newEmail: EMAIL, twoFactorCode: code });
    expect(same.status).toBe(400);

    // ...so the same code still works for the request that follows.
    expect((await askFor(cookie, { twoFactorCode: code })).status).toBe(200);
  });
});

describe('POST /api/account/email - two-factor, what a refusal costs', () => {
  const setup = async () => {
    const user = await makeUser();
    const secret = await enableTwoFactorFor(user._id, env);
    await forgetUsedCodes(user._id);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    const done = await request(app)
      .post('/api/auth/2fa')
      .set('Cookie', cookieHeader(login))
      .send({ code: totpNow(secret) });
    expect(done.status).toBe(200);
    await forgetUsedCodes(user._id);
    return { user, secret, cookie: cookieHeader(done) };
  };
  const lastStep = async () =>
    (await UserModel.findOne({ email: EMAIL }).select('+twoFactorLastStep'))!.twoFactorLastStep;

  it('keeps the code for a wrong password, an address that is taken, and a request inside the cooldown', async () => {
    const { user, secret, cookie } = await setup();
    await UserModel.create({ email: NEW_EMAIL, displayName: 'Other', passwordHash: PASSWORD_HASH });
    const code = totpNow(secret);

    const wrongPassword = await askFor(cookie, { currentPassword: 'no', twoFactorCode: code });
    const taken = await askFor(cookie, { twoFactorCode: code });
    await UserModel.updateOne({ _id: user._id }, { $set: { emailChangeSentAt: new Date() } });
    const cooling = await askFor(cookie, { newEmail: 'free@example.com', twoFactorCode: code });

    expect(wrongPassword.body.error.code).toBe('INCORRECT_PASSWORD');
    expect(taken.body.error.code).toBe('EMAIL_TAKEN');
    expect(cooling.body.error.code).toBe('EMAIL_CHANGE_COOLDOWN');
    expect(await lastStep()).toBeUndefined();

    // None of them spent it: it still opens the request that can go through.
    await skipCooldown();
    expect(
      (await askFor(cookie, { newEmail: 'free@example.com', twoFactorCode: code })).status,
    ).toBe(200);
  });

  it('gives the cooldown back when the code is refused, so the next try needs no waiting', async () => {
    const { secret, cookie } = await setup();
    const wrong = totpNow(secret) === '000000' ? '111111' : '000000';

    const refused = await askFor(cookie, { twoFactorCode: wrong });
    expect(refused.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect((await stored())!.emailChangeSentAt).toBeUndefined();

    expect((await askFor(cookie, { twoFactorCode: totpNow(secret) })).status).toBe(200);
  });

  it('leaves an older pending link alone when the code is refused', async () => {
    const { secret, cookie } = await setup();
    expect((await askFor(cookie, { twoFactorCode: totpNow(secret) })).status).toBe(200);
    const first = tokenIn(mailTo(NEW_EMAIL));
    await skipCooldown();
    mailer.clear();
    const wrong = totpNow(secret) === '000000' ? '111111' : '000000';

    const refused = await askFor(cookie, { newEmail: 'later@example.com', twoFactorCode: wrong });

    expect(refused.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    // The refused request made nothing, so it took nothing away: the first link still works.
    expect(await EmailChangeTokenModel.countDocuments()).toBe(1);
    expect((await confirm(cookie, first)).status).toBe(200);
  });

  it('spends the code of only one of two requests at the same moment', async () => {
    const { user, cookie } = await setup();
    const codes = await giveBackupCodesTo(user._id, env);

    const results = await Promise.all([
      askFor(cookie, { newEmail: 'one@example.com', twoFactorCode: codes[0]! }),
      askFor(cookie, { newEmail: 'two@example.com', twoFactorCode: codes[1]! }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
    // The loser met the cooldown before its code was looked at: only one of the ten is gone.
    const left = (await UserModel.findOne({ email: EMAIL }).select('+twoFactorBackupCodes'))!
      .twoFactorBackupCodes;
    expect(left).toHaveLength(9);
  });
});

describe('POST /api/account/email/confirm', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .post('/api/account/email/confirm')
      .send({ token: 'a'.repeat(43) });
    expect(res.status).toBe(401);
  });

  it('refuses what is not a token', async () => {
    await makeUser();
    const cookie = await signIn();
    for (const body of [
      {},
      { token: 'short' },
      { token: 'a'.repeat(44) },
      { token: 'a'.repeat(43), x: 1 },
    ]) {
      const res = await request(app)
        .post('/api/account/email/confirm')
        .set('Cookie', cookie)
        .send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('changes the address, verified, ends every session and keeps this browser signed in', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();
    const token = await askAndRead(laptop);
    mailer.clear();

    const res = await confirm(laptop, token);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(NEW_EMAIL);
    expect(res.body.user.emailVerified).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    // This browser got a fresh session...
    const fresh = cookieHeader(res);
    expect(fresh).toMatch(/at=[^;]+/);
    expect(fresh).toMatch(/rt=[^;]+/);
    const mine = await me(fresh);
    expect(mine.status).toBe(200);
    expect(mine.body.user.email).toBe(NEW_EMAIL);
    expect((await refresh(fresh)).status).toBe(200);

    // ...and every session that existed before is dead, this browser's old one included.
    expect((await me(phone)).status).toBe(401);
    expect((await refresh(phone)).status).toBe(401);
    expect((await me(laptop)).status).toBe(401);
    expect((await refresh(laptop)).status).toBe(401);

    // The new address signs in; the old one is nobody's.
    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(oldLogin.status).toBe(401);
    expect((await me(await signInAs(NEW_EMAIL))).status).toBe(200);

    const user = await UserModel.findOne({ email: NEW_EMAIL });
    expect(user!.sessionVersion).toBe(1);
    expect(user!.emailVerified).toBe(true);
    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
    await waitForAuditEntry({ action: 'account.email_change', outcome: 'success' });
  });

  it('tells the OLD address, naming the new one, with the way back and never the confirm link', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    mailer.clear();

    await confirm(cookie, token);

    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    const email = mailTo(EMAIL);
    expect(email.text).toContain(NEW_EMAIL);
    expect(email.html).toContain(NEW_EMAIL);
    expect(email.text).not.toContain(token);
    expect(email.html).not.toContain(token);
    // The way back is a link of its own (docs/account.md, "If the change was not yours").
    expect(email.text).toMatch(/undo-email-change#token=[A-Za-z0-9_-]{43}/);
  });

  it('answers even if the old address cannot be written to', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    mailer.failWith(new Error('smtp down'));

    const res = await confirm(cookie, token);

    expect(res.status).toBe(200);
    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.emailVerified).toBe(true);
  });

  it('records the change with both addresses, and never the token', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    await confirm(cookie, token);

    const entry = await waitForAuditEntry({ action: 'account.email_change', outcome: 'success' });
    const text = JSON.stringify(entry.toObject());
    expect(text).toContain(EMAIL);
    expect(text).toContain(NEW_EMAIL);
    expect(text).not.toContain(token);
  });

  it('ends the links asked for under the old address: verification, reset and further changes', async () => {
    const user = await makeUser();
    const cookie = await signIn();
    await EmailVerificationTokenModel.create({
      userId: user._id,
      tokenHash: 'v'.repeat(64),
      email: EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash: 'r'.repeat(64),
      email: EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const token = await askAndRead(cookie);

    await confirm(cookie, token);

    expect(await EmailVerificationTokenModel.countDocuments({ userId: user._id })).toBe(0);
    expect(await PasswordResetTokenModel.countDocuments({ userId: user._id })).toBe(0);
    expect(await EmailChangeTokenModel.countDocuments({ userId: user._id })).toBe(0);
  });

  it('works once', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    const first = await confirm(cookie, token);
    expect(first.status).toBe(200);

    const second = await confirm(cookieHeader(first), token);
    expect(second.status).toBe(400);
    expect(second.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
  });

  it('lets only one of two redemptions at the same moment through', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    const results = await Promise.all([confirm(cookie, token), confirm(cookie, token)]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.sessionVersion).toBe(1);
  });

  it('is refused to a different signed-in account, and is not spent by the attempt', async () => {
    await makeUser();
    await UserModel.create({
      email: 'bystander@example.com',
      displayName: 'Bystander',
      passwordHash: PASSWORD_HASH,
      emailVerified: true,
    });
    const owner = await signIn();
    const token = await askAndRead(owner);
    const bystander = await signInAs('bystander@example.com');

    const res = await confirm(bystander, token);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
    expect((await UserModel.findOne({ email: EMAIL }))!.emailVerified).toBe(true);
    expect((await me(bystander)).status).toBe(200);
    // The owner can still use the link.
    expect((await confirm(owner, token)).status).toBe(200);
    await waitForAuditEntry({
      action: 'account.email_change',
      outcome: 'failure',
      'metadata.reason': 'wrong_user',
    });
  });

  it('answers a made-up token like any other bad one', async () => {
    await makeUser();
    const res = await confirm(await signIn(), 'A'.repeat(43));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
  });

  it('refuses an expired link', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await EmailChangeTokenModel.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const res = await confirm(cookie, token);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
    expect((await UserModel.findOne({ email: EMAIL }))!.sessionVersion).toBe(0);
  });

  it('dies with a password change made after the request', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    const changed = await request(app)
      .post('/api/account/password')
      .set('Cookie', cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'a brand new passphrase 42' });
    expect(changed.status).toBe(200);

    const res = await confirm(cookieHeader(changed), token);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
    expect(await UserModel.findOne({ email: EMAIL })).not.toBeNull();
  });

  it('dies when the sessions ended some other way after the request', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await UserModel.updateOne({ email: EMAIL }, { $inc: { sessionVersion: 1 } });

    const res = await confirm(await signIn(), token);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EMAIL_CHANGE_TOKEN');
  });

  it('says so, plainly, when the address was taken since the request', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    await UserModel.create({
      email: NEW_EMAIL,
      displayName: 'Faster',
      passwordHash: PASSWORD_HASH,
    });

    const res = await confirm(cookie, token);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    const user = await UserModel.findOne({ email: EMAIL });
    expect(user).not.toBeNull();
    expect(user!.sessionVersion).toBe(0);
    expect((await me(cookie)).status).toBe(200);
    await waitForAuditEntry({
      action: 'account.email_change',
      outcome: 'failure',
      'metadata.reason': 'email_taken_meanwhile',
    });
  });

  it('answers 409 and changes nothing when the account changed under the write', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    mailer.clear();
    // The write finds the account is no longer the one the link was asked for (a race).
    vi.spyOn(UserModel, 'findOneAndUpdate').mockResolvedValueOnce(null as never);

    const res = await confirm(cookie, token);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await UserModel.findOne({ email: EMAIL }))!.sessionVersion).toBe(0);
    expect(mailer.sent).toHaveLength(0);
    await waitForAuditEntry({
      action: 'account.email_change',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });

  it('keeps the link good when the write itself throws, so the person can try again', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    vi.spyOn(UserModel, 'findOneAndUpdate').mockRejectedValueOnce(new Error('db hiccup'));

    const failed = await confirm(cookie, token);

    expect(failed.status).toBe(500);
    expect((await UserModel.findOne({ email: EMAIL }))!.sessionVersion).toBe(0);
    // The account was not touched, so the same link works at once.
    const again = await confirm(cookie, token);
    expect(again.status).toBe(200);
    expect(again.body.user.email).toBe(NEW_EMAIL);
  });

  it('has still changed the address, told its owner and killed the old sessions when a later step fails', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    mailer.clear();
    vi.spyOn(RefreshSessionModel, 'updateMany').mockRejectedValueOnce(new Error('db hiccup'));

    const res = await confirm(cookie, token);

    expect(res.status).toBe(500);
    // The write is the point of no return: the record and the mail to the owner came right after it...
    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.emailVerified).toBe(true);
    await waitForAuditEntry({ action: 'account.email_change', outcome: 'success' });
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]!.to).toBe(EMAIL);
    // ...and the version moved, so the session that asked is dead although its refresh row survived.
    expect((await me(cookie)).status).toBe(401);
    expect((await refresh(cookie)).status).toBe(401);
  });

  it('keeps a Google link: the account is still found by its Google subject', async () => {
    await makeUser({ googleId: 'google-sub-1' });
    const cookie = await signIn();
    const token = await askAndRead(cookie);

    expect((await confirm(cookie, token)).status).toBe(200);

    const user = await UserModel.findOne({ email: NEW_EMAIL });
    expect(user!.googleId).toBe('google-sub-1');
  });

  it('clears the cooldown, so a second change can be asked for right after', async () => {
    await makeUser();
    const cookie = await signIn();
    const token = await askAndRead(cookie);
    const res = await confirm(cookie, token);
    expect(res.status).toBe(200);

    mailer.clear();
    const next = await ask(cookieHeader(res), {
      newEmail: 'third@example.com',
      currentPassword: PASSWORD,
    });

    expect(next.status).toBe(200);
  });
});

describe('the service called without the route', () => {
  const serviceFor = () => {
    const logger = createLogger(env);
    const letters = createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL });
    return createEmailChangeService({
      env,
      logger,
      mailer: letters,
      sessions: createAuthService({ env, logger }),
      twoFactor: createTwoFactorService({ env, logger, mailer: letters }),
    });
  };
  const meta = { ip: '127.0.0.1', userAgent: 'test' };

  it('serves nobody whose account is suspended, for either step', async () => {
    const user = await makeUser();
    const service = serviceFor();
    await service.request(
      user._id.toString(),
      { newEmail: NEW_EMAIL, currentPassword: PASSWORD },
      meta,
    );
    const token = tokenIn(mailTo(NEW_EMAIL));
    mailer.clear();
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });

    await expect(
      service.request(
        user._id.toString(),
        { newEmail: 'other@example.com', currentPassword: PASSWORD },
        meta,
      ),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(service.confirm(user._id.toString(), token, meta)).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
    });
    expect((await UserModel.findOne({ _id: user._id }))!.email).toBe(EMAIL);
    expect(mailer.sent).toHaveLength(0);
  });

  it('does not write to an old address that was never verified', async () => {
    const user = await makeUser({ emailVerified: false });
    const service = serviceFor();

    await service.request(
      user._id.toString(),
      { newEmail: NEW_EMAIL, currentPassword: PASSWORD },
      meta,
    );
    const token = tokenIn(mailTo(NEW_EMAIL));
    mailer.clear();

    const done = await service.confirm(user._id.toString(), token, meta);

    expect(done.user.email).toBe(NEW_EMAIL);
    expect(done.user.emailVerified).toBe(true);
    // Nothing is written to a typo that may belong to a stranger. (The mail, when there is one, is
    // sent right after the write without being waited for: let those steps finish before looking.)
    await new Promise((resolve) => setImmediate(resolve));
    expect(mailer.sent).toHaveLength(0);
  });
});
