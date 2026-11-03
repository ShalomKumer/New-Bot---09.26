import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { createAddPasswordGrant } from '../../auth/add-password/grant.js';
import { AddPasswordGrantModel } from '../../auth/add-password/grant.model.js';
import { createAuthService } from '../../auth/auth.service.js';
import { hashPassword, verifyPassword } from '../../auth/password/password.js';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { UserModel } from '../../users/user.model.js';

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

const EMAIL = 'shalom@example.com';
const NEW_PASSWORD = 'a brand new passphrase 42';

const makeGoogleUser = (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: EMAIL,
    displayName: 'Shalom',
    googleId: 'google-sub-1',
    emailVerified: true,
    ...overrides,
  });

/** A session for an account that cannot sign in with a password. */
const sessionFor = async (userId: string): Promise<string> => {
  const user = await UserModel.findById(userId);
  const tokens = await createAuthService({
    env,
    logger: createTestLogger(env),
  }).issueSession(user!, { ip: undefined, userAgent: undefined });
  return `at=${tokens.accessToken}; rt=${tokens.refreshToken}`;
};

const grantFor = async (userId: string): Promise<string> => {
  const user = await UserModel.findById(userId);
  return createAddPasswordGrant(user!);
};

const add = (
  cookie: string,
  grant: string | undefined,
  body: unknown = { newPassword: NEW_PASSWORD },
) =>
  request(app)
    .post('/api/account/password/add')
    .set('Cookie', grant === undefined ? cookie : `${cookie}; pg=${grant}`)
    .send(body as object);

/** A Google-only account, signed in, holding a live grant: everything the happy path needs. */
const ready = async (overrides: Record<string, unknown> = {}) => {
  const user = await makeGoogleUser(overrides);
  const id = user._id.toString();
  return { user, id, cookie: await sessionFor(id), grant: await grantFor(id) };
};

const stored = (id: string) => UserModel.findById(id).select('+passwordHash');

describe('POST /api/account/password/add', () => {
  it('needs a session', async () => {
    const { grant } = await ready();
    const res = await add('', grant);
    expect(res.status).toBe(401);
  });

  it('is closed to an account whose email is not verified', async () => {
    const { cookie, grant } = await ready({ emailVerified: false });
    const res = await add(cookie, grant);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('answers a body that is not JSON with 415', async () => {
    const { cookie, grant } = await ready();
    const res = await request(app)
      .post('/api/account/password/add')
      .set('Cookie', `${cookie}; pg=${grant}`)
      .set('Content-Type', 'text/plain')
      .send('newPassword=whatever');
    expect(res.status).toBe(415);
  });

  it.each([
    ['missing', {}],
    ['shorter than the policy', { newPassword: 'short' }],
    ['only whitespace', { newPassword: '          ' }],
    ['longer than the hasher accepts', { newPassword: 'x'.repeat(129) }],
    ['not a string', { newPassword: 12345678901234 }],
    ['sent with a field it does not take', { newPassword: NEW_PASSWORD, currentPassword: 'x' }],
  ])('refuses a body with a password that is %s, and spends nothing', async (_name, body) => {
    const { id, cookie, grant } = await ready();

    const res = await add(cookie, grant, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await stored(id))!.passwordHash).toBeUndefined();
    expect((await AddPasswordGrantModel.findOne({ userId: id }))!.usedAt).toBeUndefined();
  });

  it('gives the account its first password, and ends every session but this browser’s new one', async () => {
    const { id, cookie, grant } = await ready();
    const otherDevice = await sessionFor(id);
    expect((await request(app).get('/api/auth/me').set('Cookie', otherDevice)).status).toBe(200);

    const res = await add(cookie, grant);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });

    const after = (await stored(id))!;
    expect(typeof after.passwordHash).toBe('string');
    expect(await verifyPassword(after.passwordHash!, NEW_PASSWORD)).toBe(true);
    expect(after.sessionVersion).toBe(1);

    // The old session and the other device are dead; the fresh cookies work.
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
    expect((await request(app).get('/api/auth/me').set('Cookie', otherDevice)).status).toBe(401);
    const raw = res.headers['set-cookie'];
    const set: string[] = Array.isArray(raw) ? raw : [];
    const fresh = set
      .filter((c) => c.startsWith('at=') || c.startsWith('rt='))
      .map((c) => c.split(';')[0]!)
      .join('; ');
    expect((await request(app).get('/api/auth/me').set('Cookie', fresh)).status).toBe(200);
    expect(await RefreshSessionModel.countDocuments({ userId: id, revokedAt: null })).toBe(1);

    // The grant is gone from the browser and from the database.
    expect(set.find((c) => c.startsWith('pg='))).toMatch(/^pg=;/);
    expect(await AddPasswordGrantModel.countDocuments({ userId: id })).toBe(0);
  });

  it('lets the account sign in with the new password afterwards, and Google still works', async () => {
    const { cookie, grant } = await ready();

    await add(cookie, grant);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: NEW_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe(EMAIL);
    expect((await UserModel.findOne({ email: EMAIL }))!.googleId).toBe('google-sub-1');
  });

  it('writes the change to the audit log - without the password - and tells the owner', async () => {
    const { id, cookie, grant } = await ready();

    await add(cookie, grant);

    const entry = await waitForAuditEntry({ action: 'account.password_add', actorUserId: id });
    expect(entry.outcome).not.toBe('failure');
    expect(JSON.stringify(entry.toObject())).not.toContain(NEW_PASSWORD);
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]!.to).toBe(EMAIL);
    expect(mailer.sent[0]!.subject).toBe('נוספה סיסמה לחשבון שלך');
    expect(mailer.sent[0]!.text).not.toContain(NEW_PASSWORD);
  });

  it('still succeeds when the mail cannot be sent', async () => {
    const { id, cookie, grant } = await ready();
    mailer.failWith(new Error('mail outage'));

    const res = await add(cookie, grant);

    expect(res.status).toBe(200);
    expect(typeof (await stored(id))!.passwordHash).toBe('string');
  });

  it('still succeeds when the mailer throws before it returns a promise', async () => {
    const { id, cookie, grant } = await ready();
    vi.spyOn(mailer, 'send').mockImplementationOnce(() => {
      throw new Error('boom');
    });

    const res = await add(cookie, grant);

    expect(res.status).toBe(200);
    expect(typeof (await stored(id))!.passwordHash).toBe('string');
  });
});

describe('POST /api/account/password/add - without proof that Google was just shown', () => {
  const expectUntouched = async (id: string) => {
    const after = (await stored(id))!;
    expect(after.passwordHash).toBeUndefined();
    expect(after.sessionVersion).toBe(0);
  };

  it('refuses a session with no grant: a stolen session cannot plant a password', async () => {
    const { id, cookie } = await ready();

    const res = await add(cookie, undefined);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    await expectUntouched(id);
    await waitForAuditEntry({
      action: 'account.password_add',
      outcome: 'failure',
      'metadata.reason': 'no_grant',
    });
  });

  it.each([
    ['empty', ''],
    ['not a token', 'not-a-token'],
    ['the right shape but unknown', 'A'.repeat(43)],
    ['an object cookie', 'j:{"a":1}'],
  ])('refuses a grant cookie that is %s', async (_name, value) => {
    const { id, cookie } = await ready();

    const res = await add(cookie, encodeURIComponent(value));

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    await expectUntouched(id);
  });

  it('refuses an expired grant', async () => {
    const { id, cookie, grant } = await ready();
    await AddPasswordGrantModel.updateOne(
      { userId: id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const res = await add(cookie, grant);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    await expectUntouched(id);
  });

  it('refuses a grant that was already used', async () => {
    const { id, cookie, grant } = await ready();
    await AddPasswordGrantModel.updateOne({ userId: id }, { $set: { usedAt: new Date() } });

    const res = await add(cookie, grant);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    await expectUntouched(id);
  });

  it('refuses another account’s grant, and leaves that grant alone', async () => {
    const { id, cookie } = await ready();
    const other = await UserModel.create({
      email: 'other@example.com',
      displayName: 'Other',
      googleId: 'google-sub-2',
      emailVerified: true,
    });
    const othersGrant = await grantFor(other._id.toString());

    const res = await add(cookie, othersGrant);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    await expectUntouched(id);
    expect((await AddPasswordGrantModel.findOne({ userId: other._id }))!.usedAt).toBeUndefined();
    expect((await stored(other._id.toString()))!.passwordHash).toBeUndefined();
  });

  it('refuses a grant from before the account’s sessions last ended', async () => {
    const { id, cookie, grant } = await ready();
    await AddPasswordGrantModel.updateOne({ userId: id }, { $set: { sessionVersion: 5 } });

    const res = await add(cookie, grant);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('REAUTH_REQUIRED');
    await expectUntouched(id);
  });

  it('refuses an account that has a password already, without spending its grant', async () => {
    const { id, cookie, grant } = await ready();
    const hash = await hashPassword('correct horse battery staple');
    await UserModel.updateOne({ _id: id }, { $set: { passwordHash: hash } });

    const res = await add(cookie, grant);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PASSWORD_ALREADY_SET');
    expect((await stored(id))!.passwordHash).toBe(hash);
    expect((await AddPasswordGrantModel.findOne({ userId: id }))!.usedAt).toBeUndefined();
  });
});

describe('POST /api/account/password/add - the rules of a password', () => {
  it('refuses a password with the email address in it, and the grant is still good', async () => {
    const { id, cookie, grant } = await ready();

    const res = await add(cookie, grant, { newPassword: `x-${EMAIL}-yz` });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      { path: 'newPassword', message: 'must not contain your email address' },
    ]);
    expect((await stored(id))!.passwordHash).toBeUndefined();
    expect((await AddPasswordGrantModel.findOne({ userId: id }))!.usedAt).toBeUndefined();

    // A retry with a good password goes through with the same grant.
    expect((await add(cookie, grant)).status).toBe(200);
  });

  it('refuses a password with the name part of the address in it', async () => {
    const { cookie, grant } = await ready();
    const res = await add(cookie, grant, { newPassword: 'my shalom password 99' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/account/password/add - races', () => {
  it('lets one of several requests with the same grant win, and the others learn nothing new', async () => {
    const { id, cookie, grant } = await ready();

    const results = await Promise.all(
      [
        'one passphrase 111',
        'two passphrase 222',
        'three passphrase 333',
        'four passphrase 444',
        'five passphrase 555',
      ].map((newPassword) => add(cookie, grant, { newPassword })),
    );

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    for (const r of results.filter((r) => r.status !== 200)) {
      expect([401, 403, 409]).toContain(r.status);
    }
    const after = (await stored(id))!;
    expect(after.sessionVersion).toBe(1);
    expect(typeof after.passwordHash).toBe('string');
  }, 20_000);

  it('does not overwrite a password that landed while this one was being hashed', async () => {
    const { id, cookie, grant } = await ready();
    const hash = await hashPassword('correct horse battery staple');
    const original = UserModel.findOneAndUpdate.bind(UserModel);
    vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementationOnce(((...args: unknown[]) =>
      UserModel.updateOne({ _id: id }, { $set: { passwordHash: hash } }).then(() =>
        (original as (...a: unknown[]) => unknown)(...args),
      )) as never);

    const res = await add(cookie, grant);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect((await stored(id))!.passwordHash).toBe(hash);
    await waitForAuditEntry({
      action: 'account.password_add',
      outcome: 'failure',
      'metadata.reason': 'changed_meanwhile',
    });
  });

  it('does not write when the account’s sessions ended while this was being done', async () => {
    const { id, cookie, grant } = await ready();
    const original = UserModel.findOneAndUpdate.bind(UserModel);
    vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementationOnce(((...args: unknown[]) =>
      UserModel.updateOne({ _id: id }, { $inc: { sessionVersion: 1 } }).then(() =>
        (original as (...a: unknown[]) => unknown)(...args),
      )) as never);

    const res = await add(cookie, grant);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ACCOUNT_CHANGED');
    expect((await stored(id))!.passwordHash).toBeUndefined();
    // A write that did not go through still cost the grant: one grant, one try.
    expect((await AddPasswordGrantModel.findOne({ userId: id }))!.usedAt).toBeInstanceOf(Date);
  });
});
