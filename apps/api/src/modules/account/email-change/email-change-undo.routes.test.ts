import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer, type OutgoingEmail } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  forgetUsedCodes,
  giveBackupCodesTo,
  totpNow,
  useMemoryMongo,
  waitForAuditEntry,
  ACCEPTED_LEGAL,
} from '../../../test/helpers.js';
import { createAuthService } from '../../auth/auth.service.js';
import { createTwoFactorService } from '../../auth/two-factor/two-factor.service.js';
import { EmailVerificationTokenModel } from '../../auth/email-verification/email-verification-token.model.js';
import { hashPassword } from '../../auth/password/password.js';
import { PasswordResetTokenModel } from '../../auth/password-reset/password-reset-token.model.js';
import { UserModel } from '../../users/user.model.js';
import { EmailChangeTokenModel } from './email-change-token.model.js';
import { EmailChangeUndoTokenModel } from './email-change-undo-token.model.js';
import { createEmailChangeService, EMAIL_CHANGE_UNDO_TTL_DAYS } from './email-change.service.js';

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
const NEW_EMAIL = 'thief@example.com';
const THIRD_EMAIL = 'third@example.com';
const CONFIRM_PATTERN = /account\/confirm-email\?token=([A-Za-z0-9_-]{43})/;
const UNDO_PATTERN = /undo-email-change#token=([A-Za-z0-9_-]{43})/;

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

const login = (email: string, password: string) =>
  request(app).post('/api/auth/login').send({ email, password });
const signInAs = async (email: string, password = PASSWORD) => {
  const res = await login(email, password);
  expect(res.status).toBe(200);
  return cookieHeader(res);
};
const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);

const undo = (body: unknown) =>
  request(app)
    .post('/api/auth/email-change-undo')
    .send(body as object);
const undoWith = (token: string, extra: Record<string, unknown> = {}) =>
  undo({ token, password: NEW_PASSWORD, ...extra });

const mailsTo = (to: string): OutgoingEmail[] => mailer.sent.filter((email) => email.to === to);
const readToken = (email: OutgoingEmail, pattern: RegExp): string => {
  const match = pattern.exec(email.text);
  expect(match).not.toBeNull();
  return match![1]!;
};

/**
 * Walks the whole change as its owner would - or as whoever holds a session of the account: asks,
 * opens the link in the new address's mail, and returns the "this was not me" token that went to the
 * address the account just left, with the cookies of the session the change leaves behind.
 */
const changeAddress = async (
  cookie: string,
  from: string,
  to: string,
  extra: Record<string, unknown> = {},
): Promise<{ undoToken: string; cookie: string }> => {
  const asked = await request(app)
    .post('/api/account/email')
    .set('Cookie', cookie)
    .send({ newEmail: to, currentPassword: PASSWORD, ...extra });
  expect(asked.status).toBe(200);
  const confirmToken = readToken(mailsTo(to)[0]!, CONFIRM_PATTERN);
  mailer.clear();

  const done = await request(app)
    .post('/api/account/email/confirm')
    .set('Cookie', cookie)
    .send({ token: confirmToken });
  expect(done.status).toBe(200);

  await vi.waitFor(() => expect(mailsTo(from)).toHaveLength(1));
  const undoToken = readToken(mailsTo(from)[0]!, UNDO_PATTERN);
  mailer.clear();
  return { undoToken, cookie: cookieHeader(done) };
};

const randomToken = (): string => randomBytes(32).toString('base64url');

describe('the link in the old address mail', () => {
  it('goes to the address the account left, in the fragment, and only its hash is stored', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const asked = await request(app)
      .post('/api/account/email')
      .set('Cookie', cookie)
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    expect(asked.status).toBe(200);
    const confirmToken = readToken(mailsTo(NEW_EMAIL)[0]!, CONFIRM_PATTERN);
    mailer.clear();

    await request(app)
      .post('/api/account/email/confirm')
      .set('Cookie', cookie)
      .send({ token: confirmToken });

    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    const mail = mailsTo(EMAIL)[0]!;
    const undoToken = readToken(mail, UNDO_PATTERN);
    expect(mail.text).toContain(`http://localhost:5173/undo-email-change#token=${undoToken}`);
    expect(mail.html).toContain(
      `href="http://localhost:5173/undo-email-change#token=${undoToken}"`,
    );
    expect(mail.text).toContain(NEW_EMAIL);
    expect(mail.text).toContain('אימות דו-שלבי');
    expect(mail.html).toContain('אימות דו-שלבי');
    // The confirm link of the change is not in it, and the new address is sent nothing.
    expect(mail.text).not.toContain(confirmToken);
    expect(mailsTo(NEW_EMAIL)).toHaveLength(0);

    const rows = await EmailChangeUndoTokenModel.find();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.restoreEmail).toBe(EMAIL);
    expect(JSON.stringify(rows[0])).not.toContain(undoToken);
    const days = (rows[0]!.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(EMAIL_CHANGE_UNDO_TTL_DAYS - 0.01);
    expect(days).toBeLessThanOrEqual(EMAIL_CHANGE_UNDO_TTL_DAYS);
  });

  it('is not made, and no mail is sent, when the old address was never verified', async () => {
    const user = await makeUser({ emailVerified: false });
    const logger = createTestLogger(env);
    const letters = createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL });
    const service = createEmailChangeService({
      env,
      logger,
      mailer: letters,
      sessions: createAuthService({ env, logger }),
      twoFactor: createTwoFactorService({ env, logger, mailer: letters }),
    });
    const meta = { ip: '127.0.0.1', userAgent: 'test' };
    await service.request(
      user._id.toString(),
      { newEmail: NEW_EMAIL, currentPassword: PASSWORD },
      meta,
    );
    const confirmToken = readToken(mailsTo(NEW_EMAIL)[0]!, CONFIRM_PATTERN);
    mailer.clear();

    const done = await service.confirm(user._id.toString(), confirmToken, meta);

    expect(done.user.email).toBe(NEW_EMAIL);
    // Nothing is written to a typo that may belong to a stranger, and there is no way back to give it.
    await new Promise((resolve) => setImmediate(resolve));
    expect(mailer.sent).toHaveLength(0);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(0);
  });

  it('is dropped again when the address did not move after all', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const asked = await request(app)
      .post('/api/account/email')
      .set('Cookie', cookie)
      .send({ newEmail: NEW_EMAIL, currentPassword: PASSWORD });
    expect(asked.status).toBe(200);
    const confirmToken = readToken(mailsTo(NEW_EMAIL)[0]!, CONFIRM_PATTERN);
    mailer.clear();
    vi.spyOn(UserModel, 'findOneAndUpdate').mockRejectedValueOnce(new Error('db hiccup'));

    const failed = await request(app)
      .post('/api/account/email/confirm')
      .set('Cookie', cookie)
      .send({ token: confirmToken });

    expect(failed.status).toBe(500);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(0);
    await new Promise((resolve) => setImmediate(resolve));
    expect(mailer.sent).toHaveLength(0);
    // The same link works at once, and then the undo link exists.
    const again = await request(app)
      .post('/api/account/email/confirm')
      .set('Cookie', cookie)
      .send({ token: confirmToken });
    expect(again.status).toBe(200);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(1);
  });
});

describe('POST /api/auth/email-change-undo', () => {
  it('puts the old address back, sets the new password, ends every session and signs nobody in', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    // Whoever changed it holds a session of the account under its new address.
    expect((await me(changed.cookie)).status).toBe(200);

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    // It only clears cookies: nothing in the response is a new session.
    const setCookies = (res.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(setCookies.length).toBeGreaterThan(0);
    for (const c of setCookies) expect(c).toMatch(/^(at|rt|tf|pg|gs)=;/);
    expect(setCookies.map((c) => c.split('=')[0]).sort()).toEqual(['at', 'gs', 'pg', 'rt', 'tf']);

    const after = (await UserModel.findById(user._id).select('+passwordHash'))!;
    expect(after.email).toBe(EMAIL);
    expect(after.emailVerified).toBe(true);
    // Every session of the account is dead: access tokens through `sv`, refresh tokens by their rows.
    expect((await me(changed.cookie)).status).toBe(401);
    expect((await refresh(changed.cookie)).status).toBe(401);
    expect((await me(cookie)).status).toBe(401);
    // The password the owner chose works; the old one does not; the address the thief used is gone.
    expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200);
    expect((await login(EMAIL, PASSWORD)).status).toBe(401);
    expect((await login(NEW_EMAIL, NEW_PASSWORD)).status).toBe(401);
    expect(await UserModel.countDocuments({ email: NEW_EMAIL })).toBe(0);
  });

  it('still works after the person who changed the address changed the password and signed the others out', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const changedPassword = await request(app)
      .post('/api/account/password')
      .set('Cookie', changed.cookie)
      .send({ currentPassword: PASSWORD, newPassword: 'the thieves own passphrase 7' });
    expect(changedPassword.status).toBe(200);
    const stolen = cookieHeader(changedPassword);
    const signedOut = await request(app)
      .post('/api/auth/sign-out-others')
      .set('Cookie', stolen)
      .send({});
    expect(signedOut.status).toBe(200);

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(200);
    expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200);
    expect((await login(EMAIL, 'the thieves own passphrase 7')).status).toBe(401);
  });

  it('undoes a chain of changes with the first link, and every other link dies with it', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const first = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const second = await changeAddress(first.cookie, NEW_EMAIL, THIRD_EMAIL);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(2);

    const res = await undoWith(first.undoToken);

    expect(res.status).toBe(200);
    expect((await UserModel.findOne({ email: EMAIL }))!.emailVerified).toBe(true);
    expect(await UserModel.countDocuments({ email: { $in: [NEW_EMAIL, THIRD_EMAIL] } })).toBe(0);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(0);
    const late = await undoWith(second.undoToken);
    expect(late.status).toBe(400);
    expect(late.body.error.code).toBe('INVALID_EMAIL_CHANGE_UNDO_TOKEN');
  });

  it('puts back an intermediate address with the later link, if that is the one the owner has', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const first = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const second = await changeAddress(first.cookie, NEW_EMAIL, THIRD_EMAIL);

    const res = await undoWith(second.undoToken);

    expect(res.status).toBe(200);
    expect(await UserModel.countDocuments({ email: NEW_EMAIL })).toBe(1);
    expect(await UserModel.countDocuments({ email: { $in: [EMAIL, THIRD_EMAIL] } })).toBe(0);
  });

  it('cannot be used to cancel an earlier link: a chain made by whoever holds the account leaves the owner theirs', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    // Whoever holds the account moves it twice, so that the second link is mailed to an inbox they read...
    const first = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const second = await changeAddress(first.cookie, NEW_EMAIL, THIRD_EMAIL);
    await UserModel.updateOne({ _id: user._id }, { $set: { googleId: 'google-of-thief' } });
    // ...and redeems it with a password of their own.
    expect(
      (await undoWith(second.undoToken, { password: 'the thieves own passphrase 7' })).status,
    ).toBe(200);
    expect((await UserModel.findById(user._id))!.email).toBe(NEW_EMAIL);

    // The owner's link from the first change still works, and wins.
    const res = await undoWith(first.undoToken);

    expect(res.status).toBe(200);
    const after = (await UserModel.findById(user._id))!;
    expect(after.email).toBe(EMAIL);
    expect(after.googleId).toBeUndefined();
    expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200);
    expect((await login(EMAIL, 'the thieves own passphrase 7')).status).toBe(401);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(0);
  });

  it('removes a Google sign-in that was linked after the change - and keeps one that was there before', async () => {
    const withoutGoogle = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    await UserModel.updateOne(
      { _id: withoutGoogle._id },
      { $set: { googleId: 'google-of-thief' } },
    );

    expect((await undoWith(changed.undoToken)).status).toBe(200);
    expect((await UserModel.findById(withoutGoogle._id))!.googleId).toBeUndefined();
    const entry = await waitForAuditEntry({
      action: 'account.email_change_undo',
      outcome: 'success',
    });
    expect(entry.metadata).toMatchObject({ googleUnlinked: true });

    await UserModel.deleteMany({});
    await EmailChangeUndoTokenModel.deleteMany({});
    mailer.clear();
    const withGoogle = await makeUser({ googleId: 'google-of-owner' });
    const cookie2 = await signInAs(EMAIL);
    const changed2 = await changeAddress(cookie2, EMAIL, NEW_EMAIL);

    expect((await undoWith(changed2.undoToken)).status).toBe(200);
    expect((await UserModel.findById(withGoogle._id))!.googleId).toBe('google-of-owner');
  });

  it('keeps a Google sign-in that was already there when a later link was made', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const first = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    await UserModel.updateOne({ _id: user._id }, { $set: { googleId: 'google-of-thief' } });
    const second = await changeAddress(first.cookie, NEW_EMAIL, THIRD_EMAIL);

    // The later link restores the address the account had when Google was already linked: it stays.
    expect((await undoWith(second.undoToken)).status).toBe(200);
    expect((await UserModel.findById(user._id))!.googleId).toBe('google-of-thief');
  });

  it('ends the links asked for under the address that was taken off, and the other changes of the account', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    await EmailChangeTokenModel.create({
      userId: user._id,
      tokenHash: 'a'.repeat(64),
      fromEmail: NEW_EMAIL,
      newEmail: 'someone@example.com',
      sessionVersion: 1,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash: 'b'.repeat(64),
      email: NEW_EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await EmailVerificationTokenModel.create({
      userId: user._id,
      tokenHash: 'c'.repeat(64),
      email: NEW_EMAIL,
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect((await undoWith(changed.undoToken)).status).toBe(200);

    expect(await EmailChangeTokenModel.countDocuments()).toBe(0);
    expect(await PasswordResetTokenModel.countDocuments()).toBe(0);
    expect(await EmailVerificationTokenModel.countDocuments()).toBe(0);
    expect(await EmailChangeUndoTokenModel.countDocuments()).toBe(0);
  });

  it('lifts the login lock the thief may have set', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    await UserModel.updateOne(
      { _id: user._id },
      { $set: { failedLoginCount: 5, lockedUntil: new Date(Date.now() + 60 * 60 * 1000) } },
    );

    expect((await undoWith(changed.undoToken)).status).toBe(200);

    const after = (await UserModel.findById(user._id).select('+failedLoginCount'))!;
    expect(after.failedLoginCount).toBe(0);
    expect(after.lockedUntil).toBeUndefined();
    expect((await login(EMAIL, NEW_PASSWORD)).status).toBe(200);
  });

  it('tells both addresses: the one taken off the account, and the one it came back to', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);

    await undoWith(changed.undoToken);

    await vi.waitFor(() => expect(mailer.sent).toHaveLength(2));
    const off = mailsTo(NEW_EMAIL)[0]!;
    expect(off.text).toContain(EMAIL);
    // No button and no token: its only links are the footer's two, which every mail has (docs/design/emails.md, rule 33).
    expect(off.text.match(/https?:\/\/\S+/g)).toEqual([
      'http://localhost:5173/legal/privacy',
      'http://localhost:5173/contact',
    ]);
    expect(off.html?.match(/href="[^"]*"/g)).toEqual([
      'href="http://localhost:5173/legal/privacy"',
      'href="http://localhost:5173/contact"',
    ]);
    const back = mailsTo(EMAIL)[0]!;
    expect(back.subject).toBe('הסיסמה שלך שונתה');
  });

  it('answers even if the mail cannot be sent', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    mailer.failWith(new Error('smtp down'));

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(200);
    expect((await UserModel.findOne({ email: EMAIL }))!.emailVerified).toBe(true);
  });

  it('records the undo with both addresses, and never the token or the password', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);

    await undoWith(changed.undoToken);

    const entry = await waitForAuditEntry({
      action: 'account.email_change_undo',
      outcome: 'success',
    });
    const text = JSON.stringify(entry.toObject());
    expect(text).toContain(EMAIL);
    expect(text).toContain(NEW_EMAIL);
    expect(text).not.toContain(changed.undoToken);
    expect(text).not.toContain(NEW_PASSWORD);
  });
});

describe('POST /api/auth/email-change-undo - a bad link', () => {
  const expectInvalid = (res: request.Response) => {
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_EMAIL_CHANGE_UNDO_TOKEN');
    return res.body.error.message as string;
  };

  it('is one answer for an unknown, a used, an expired, a suspended and an already-restored link', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const messages: string[] = [];

    messages.push(expectInvalid(await undoWith(randomToken())));

    const hash = (await EmailChangeUndoTokenModel.findOne())!.tokenHash;
    await EmailChangeUndoTokenModel.updateOne(
      { tokenHash: hash },
      { $set: { usedAt: new Date() } },
    );
    messages.push(expectInvalid(await undoWith(changed.undoToken)));
    await EmailChangeUndoTokenModel.updateOne({ tokenHash: hash }, { $unset: { usedAt: 1 } });

    await EmailChangeUndoTokenModel.updateOne(
      { tokenHash: hash },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    messages.push(expectInvalid(await undoWith(changed.undoToken)));
    await EmailChangeUndoTokenModel.updateOne(
      { tokenHash: hash },
      { $set: { expiresAt: new Date(Date.now() + 60_000) } },
    );

    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'suspended' } });
    messages.push(expectInvalid(await undoWith(changed.undoToken)));
    await UserModel.updateOne({ _id: user._id }, { $set: { status: 'active' } });

    // The account is at that address already: there is nothing to put back.
    await UserModel.updateOne({ _id: user._id }, { $set: { email: EMAIL } });
    messages.push(expectInvalid(await undoWith(changed.undoToken)));

    expect(new Set(messages).size).toBe(1);
    // A suspended account stays as it was, address included.
    await UserModel.updateOne({ _id: user._id }, { $set: { email: NEW_EMAIL } });
    expect((await undoWith(changed.undoToken)).status).toBe(200);
  });

  it('refuses a body that is not what the page sends, without looking the link up', async () => {
    const good = randomToken();
    for (const body of [
      {},
      { token: good },
      { password: NEW_PASSWORD },
      { token: 'short', password: NEW_PASSWORD },
      { token: `${good}x`, password: NEW_PASSWORD },
      { token: good, password: NEW_PASSWORD, extra: 1 },
      { token: good, password: 'short' },
      { token: good, password: NEW_PASSWORD, twoFactorCode: 'abc' },
    ]) {
      const res = await undo(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await undo('not json')).status).toBeGreaterThanOrEqual(400);
  });

  it('needs no session - and a cookie it is given does not change the answer', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);

    const res = await request(app)
      .post('/api/auth/email-change-undo')
      .set('Cookie', changed.cookie)
      .send({ token: changed.undoToken, password: NEW_PASSWORD });

    expect(res.status).toBe(200);
  });

  it('can be used only once, even by two requests at the same moment', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);

    const results = await Promise.all([
      undoWith(changed.undoToken),
      undoWith(changed.undoToken, { password: 'another good passphrase 99' }),
      undoWith(changed.undoToken, { password: 'yet another passphrase 100' }),
    ]);

    expect(results.filter((res) => res.status === 200)).toHaveLength(1);
    for (const res of results.filter((r) => r.status !== 200)) expectInvalid(res);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
  });

  it('refuses a password that contains the address, and a weak one, without spending the link', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);

    const containing = await undoWith(changed.undoToken, {
      password: 'my shalom is the best 1234',
    });
    expect(containing.status).toBe(400);
    expect(containing.body.error.code).toBe('VALIDATION_ERROR');
    expect(JSON.stringify(containing.body.error.details)).toContain('password');
    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.emailVerified).toBe(true);

    expect((await undoWith(changed.undoToken)).status).toBe(200);
  });
});

describe('POST /api/auth/email-change-undo - with two-factor on', () => {
  const setUp = async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const secret = await enableTwoFactorFor(user._id, env);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL, {
      twoFactorCode: totpNow(secret),
    });
    await forgetUsedCodes(user._id);
    return { user, secret, changed };
  };

  it('asks for the code first, and a missing or wrong one costs the link nothing', async () => {
    const { secret, changed } = await setUp();

    const missing = await undoWith(changed.undoToken);
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');

    const wrong = totpNow(secret) === '000000' ? '111111' : '000000';
    const refused = await undoWith(changed.undoToken, { twoFactorCode: wrong });
    expect(refused.status).toBe(400);
    expect(refused.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');

    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.emailVerified).toBe(true);
    const ok = await undoWith(changed.undoToken, { twoFactorCode: totpNow(secret) });
    expect(ok.status).toBe(200);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(1);
    await waitForAuditEntry({
      action: 'account.email_change_undo',
      outcome: 'failure',
      'metadata.reason': 'two_factor_code_required',
    });
  });

  it('takes a backup code, once', async () => {
    const { user, changed } = await setUp();
    const codes = await giveBackupCodesTo(user._id, env);

    const res = await undoWith(changed.undoToken, { twoFactorCode: codes[0]! });

    expect(res.status).toBe(200);
    const left = (await UserModel.findById(user._id).select('+twoFactorBackupCodes'))!
      .twoFactorBackupCodes;
    expect(left).toHaveLength(codes.length - 1);
  });

  it('says the address is taken before a code is spent on it', async () => {
    const { user, secret, changed } = await setUp();
    const squatter = await UserModel.create({
      email: EMAIL,
      displayName: 'Other',
      googleId: 'someone-elses-google',
      emailVerified: true,
    });
    const code = totpNow(secret);

    const taken = await undoWith(changed.undoToken, { twoFactorCode: code });

    expect(taken.status).toBe(409);
    expect(taken.body.error.code).toBe('EMAIL_TAKEN');
    expect(
      (await UserModel.findById(user._id).select('+twoFactorLastStep'))!.twoFactorLastStep,
    ).toBeUndefined();
    // The same code still works once the address is free.
    await UserModel.deleteOne({ _id: squatter._id });
    expect((await undoWith(changed.undoToken, { twoFactorCode: code })).status).toBe(200);
  });

  it('shares the code lock: too many wrong codes close the route, and the link stays good', async () => {
    const { user, secret, changed } = await setUp();
    const wrong = totpNow(secret) === '000000' ? '111111' : '000000';

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const refused = await undoWith(changed.undoToken, { twoFactorCode: wrong });
      expect(refused.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    }
    const locked = await undoWith(changed.undoToken, { twoFactorCode: totpNow(secret) });

    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.emailVerified).toBe(true);
    // When the lock runs out the same link works.
    await forgetUsedCodes(user._id);
    expect((await undoWith(changed.undoToken, { twoFactorCode: totpNow(secret) })).status).toBe(
      200,
    );
  });

  it('does not take a code that was just used for something else', async () => {
    const { user, secret, changed } = await setUp();
    const code = totpNow(secret);
    await UserModel.updateOne(
      { _id: user._id },
      { $set: { twoFactorLastStep: Math.floor(Date.now() / 30_000) } },
    );

    const res = await undoWith(changed.undoToken, { twoFactorCode: code });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(await UserModel.countDocuments({ email: NEW_EMAIL })).toBe(1);
  });
});

describe('POST /api/auth/email-change-undo - when the account moved meanwhile', () => {
  it('says plainly that the address is taken, and keeps the link good', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    // An account registered with Google for that address while the link was out.
    const squatter = await UserModel.create({
      email: EMAIL,
      displayName: 'Other',
      googleId: 'someone-elses-google',
      emailVerified: true,
    });

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    // Nothing moved: the account has its address, its password and its sessions.
    const after = (await UserModel.findById(user._id).select('+passwordHash'))!;
    expect(after.email).toBe(NEW_EMAIL);
    expect(after.sessionVersion).toBe(1);
    expect((await me(changed.cookie)).status).toBe(200);
    await waitForAuditEntry({
      action: 'account.email_change_undo',
      outcome: 'failure',
      'metadata.reason': 'email_taken',
    });

    // And the link was not spent: once the address is free again, it works.
    await UserModel.deleteOne({ _id: squatter._id });
    expect((await undoWith(changed.undoToken)).status).toBe(200);
  });

  it('asks for the code it did not ask for when two-factor was turned on while the password was hashed', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const realUpdateOne = UserModel.updateOne.bind(UserModel);
    vi.spyOn(UserModel, 'updateOne').mockImplementationOnce(((filter: never, update: never) =>
      UserModel.collection
        .updateOne({ _id: user._id }, { $set: { twoFactorEnabled: true } })
        .then(() => realUpdateOne(filter, update))) as never);

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect((await UserModel.findById(user._id))!.email).toBe(NEW_EMAIL);
    // The link is still good, and now it asks for the code.
    const again = await undoWith(changed.undoToken);
    expect(again.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');
  });

  it('says the same, and keeps the link good, when the address is taken after the first look', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    const squatter = await UserModel.create({
      email: EMAIL,
      displayName: 'Other',
      googleId: 'someone-elses-google',
      emailVerified: true,
    });
    // The first look finds nothing (the account that has the address registered a moment later).
    vi.spyOn(UserModel, 'exists').mockResolvedValueOnce(null as never);

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect((await UserModel.findById(user._id))!.email).toBe(NEW_EMAIL);
    await waitForAuditEntry({
      action: 'account.email_change_undo',
      outcome: 'failure',
      'metadata.reason': 'email_taken_meanwhile',
    });
    await UserModel.deleteOne({ _id: squatter._id });
    expect((await undoWith(changed.undoToken)).status).toBe(200);
  });

  it('keeps the link good when the write itself throws', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    vi.spyOn(UserModel, 'updateOne').mockRejectedValueOnce(new Error('db hiccup'));

    const failed = await undoWith(changed.undoToken);

    expect(failed.status).toBe(500);
    expect((await UserModel.findOne({ email: NEW_EMAIL }))!.sessionVersion).toBe(1);
    expect((await undoWith(changed.undoToken)).status).toBe(200);
  });

  it('says the account changed - and keeps the link good - when the write finds nothing to change', async () => {
    const user = await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    // The account moved (a second change, a suspension) between the checks and the write.
    vi.spyOn(UserModel, 'updateOne').mockResolvedValueOnce({
      acknowledged: true,
      matchedCount: 0,
      modifiedCount: 0,
      upsertedCount: 0,
      upsertedId: null,
    } as never);

    const res = await undoWith(changed.undoToken);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect((await UserModel.findById(user._id))!.email).toBe(NEW_EMAIL);
    await waitForAuditEntry({
      action: 'account.email_change_undo',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
    // The link is still good: asked again, it restores the address.
    expect((await undoWith(changed.undoToken)).status).toBe(200);
    expect((await UserModel.findById(user._id))!.email).toBe(EMAIL);
  });
});

describe('registering while the link is out', () => {
  const register = (email: string) =>
    request(app).post('/api/auth/register').send({
      email,
      displayName: 'Stranger',
      password: 'some strong passphrase 55',
      legal: ACCEPTED_LEGAL,
    });

  it('is refused for the old address, like an address that is taken - until the link expires', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    await changeAddress(cookie, EMAIL, NEW_EMAIL);

    const refused = await register(EMAIL);
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe('EMAIL_TAKEN');
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(0);
    await waitForAuditEntry({
      action: 'auth.register',
      outcome: 'failure',
      'metadata.reason': 'email_held_for_undo',
    });

    await EmailChangeUndoTokenModel.updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1) } },
    );
    expect((await register(EMAIL)).status).toBe(201);
  });

  it('is refused once the link is used, because the account has the address again', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    const changed = await changeAddress(cookie, EMAIL, NEW_EMAIL);
    await undoWith(changed.undoToken);

    const res = await register(EMAIL);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('is refused in the moment a link was spent and the address is not yet written back', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    await changeAddress(cookie, EMAIL, NEW_EMAIL);
    await EmailChangeUndoTokenModel.updateMany({}, { $set: { usedAt: new Date() } });

    const refused = await register(EMAIL);
    expect(refused.status).toBe(409);
    expect(await UserModel.countDocuments({ email: EMAIL })).toBe(0);

    // A link spent long ago holds nothing (and the address is the account's if the undo went through).
    await EmailChangeUndoTokenModel.updateMany(
      {},
      { $set: { usedAt: new Date(Date.now() - 5 * 60 * 1000) } },
    );
    expect((await register(EMAIL)).status).toBe(201);
  });

  it('is open for any other address', async () => {
    await makeUser();
    const cookie = await signInAs(EMAIL);
    await changeAddress(cookie, EMAIL, NEW_EMAIL);

    expect((await register('unrelated@example.com')).status).toBe(201);
  });
});
