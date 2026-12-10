import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../../test/helpers.js';
import { hashPassword } from '../../auth/password/password.js';
import { UserModel } from '../../users/user.model.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  mailer: createMemoryMailer(),
});

const PASSWORD = 'correct horse battery staple';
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

/** The `Cookie` header a browser would send back after signing in. */
const signIn = async (): Promise<string> => {
  const res = await request(app).post('/api/auth/login').send({ email: EMAIL, password: PASSWORD });
  expect(res.status).toBe(200);
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);
const setPreferences = (cookie: string, body: unknown) =>
  request(app)
    .patch('/api/account/preferences')
    .set('Cookie', cookie)
    .send(body as object);

describe('PATCH /api/account/preferences', () => {
  it('needs a session', async () => {
    const res = await request(app).patch('/api/account/preferences').send({ hideAmounts: true });
    expect(res.status).toBe(401);
  });

  it('starts as not hidden, for an account made before the field existed too', async () => {
    await makeUser();
    // An older document has no such field at all: it must read as "not hidden", never as missing.
    await UserModel.collection.updateOne({ email: EMAIL }, { $unset: { hideAmounts: '' } });
    const cookie = await signIn();

    expect((await me(cookie)).body.user.hideAmounts).toBe(false);
  });

  it('saves the choice, answers with the person, and every later request sees it', async () => {
    await makeUser();
    const cookie = await signIn();

    const hidden = await setPreferences(cookie, { hideAmounts: true });
    expect(hidden.status).toBe(200);
    expect(hidden.body.user.hideAmounts).toBe(true);
    expect((await me(cookie)).body.user.hideAmounts).toBe(true);
    expect((await UserModel.findOne({ email: EMAIL }))!.hideAmounts).toBe(true);

    const shown = await setPreferences(cookie, { hideAmounts: false });
    expect(shown.body.user.hideAmounts).toBe(false);
    expect((await me(cookie)).body.user.hideAmounts).toBe(false);
  });

  it('follows the person to another device', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();

    await setPreferences(phone, { hideAmounts: true });

    expect((await me(laptop)).body.user.hideAmounts).toBe(true);
  });

  it('keeps every session and changes nothing but the choice', async () => {
    await makeUser();
    const phone = await signIn();
    const laptop = await signIn();
    const before = await UserModel.findOne({ email: EMAIL });

    await setPreferences(laptop, { hideAmounts: true });

    expect((await me(phone)).status).toBe(200);
    const after = await UserModel.findOne({ email: EMAIL });
    expect(after!.sessionVersion).toBe(before!.sessionVersion);
    expect(after!.role).toBe('user');
    expect(after!.displayName).toBe('Shalom');
  });

  it('does not touch another account', async () => {
    await makeUser();
    await makeUser({ email: 'other@example.com', displayName: 'Other' });
    const cookie = await signIn();

    await setPreferences(cookie, { hideAmounts: true });

    expect((await UserModel.findOne({ email: 'other@example.com' }))!.hideAmounts).toBe(false);
  });

  it.each([
    ['missing', {}],
    ['a word', { hideAmounts: 'true' }],
    ['a number', { hideAmounts: 1 }],
    ['null', { hideAmounts: null }],
    ['a field it must not accept', { hideAmounts: true, role: 'admin' }],
    ['an unknown field alone', { role: 'admin' }],
  ])('refuses a body that is %s and changes nothing', async (_label, body) => {
    await makeUser();
    const cookie = await signIn();

    const res = await setPreferences(cookie, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const user = await UserModel.findOne({ email: EMAIL });
    expect(user!.hideAmounts).toBe(false);
    expect(user!.role).toBe('user');
  });

  it('refuses a body that is not JSON', async () => {
    await makeUser();
    const cookie = await signIn();

    const res = await request(app)
      .patch('/api/account/preferences')
      .set('Cookie', cookie)
      .set('Content-Type', 'text/plain')
      .send('hideAmounts=true');

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await UserModel.findOne({ email: EMAIL }))!.hideAmounts).toBe(false);
  });

  it('is closed to an account that is not active', async () => {
    await makeUser();
    const cookie = await signIn();
    await UserModel.updateOne({ email: EMAIL }, { $set: { status: 'suspended' } });

    const res = await setPreferences(cookie, { hideAmounts: true });

    // The sign-in guard answers first (a suspended account is 403); either way nothing is written.
    expect([401, 403]).toContain(res.status);
    expect((await UserModel.findOne({ email: EMAIL }))!.hideAmounts).toBe(false);
  });
});
