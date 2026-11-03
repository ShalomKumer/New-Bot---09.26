import { randomBytes, randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { hashPassword } from '../../auth/password/password.js';
import { hashRefreshToken } from '../../auth/session/tokens.js';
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
});

const PASSWORD = 'correct horse battery staple';
const NEW_PASSWORD = 'a brand new passphrase 42';
const PASSWORD_HASH = await hashPassword(PASSWORD);
const EMAIL = 'shalom@example.com';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0';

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

/** One cookie of a `Cookie` header: `at` is the access token, `rt` the refresh token. */
const cookieOf = (header: string, name: 'at' | 'rt'): string =>
  header
    .split('; ')
    .filter((c) => c.startsWith(`${name}=`))
    .join('; ');

/** A sign-in from a browser that calls itself `userAgent`. Returns the `Cookie` header it would send. */
const signInFrom = async (
  userAgent: string,
  email = EMAIL,
  password = PASSWORD,
): Promise<string> => {
  const res = await request(app)
    .post('/api/auth/login')
    .set('User-Agent', userAgent)
    .send({ email, password });
  expect(res.status).toBe(200);
  return cookieHeader(res);
};

const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);
const refresh = (cookie: string) => request(app).post('/api/auth/refresh').set('Cookie', cookie);
const list = (cookie?: string) => {
  const req = request(app).get('/api/auth/sessions');
  return cookie === undefined ? req : req.set('Cookie', cookie);
};
const end = (cookie: string | undefined, body: unknown) => {
  const req = request(app).post('/api/auth/sessions/end');
  return (cookie === undefined ? req : req.set('Cookie', cookie)).send(body as object);
};

interface Device {
  id: string;
  current: boolean;
  browser: string | null;
  os: string | null;
  ip: string | null;
  lastActiveAt: string;
}
const devicesOf = (res: request.Response): Device[] => (res.body as { devices: Device[] }).devices;

/** A live sign-in that no browser holds, for the cases a login cannot make (another family, an old version). */
const seedSession = (userId: Types.ObjectId, overrides: Record<string, unknown> = {}) =>
  RefreshSessionModel.create({
    userId,
    tokenHash: randomBytes(32).toString('hex'),
    familyId: randomUUID(),
    sessionVersion: 0,
    signedInAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    ...overrides,
  });

const familyOfCookie = async (cookie: string): Promise<string> => {
  const [first] = devicesOf(await list(cookie));
  return first!.id;
};

describe('GET /api/auth/sessions', () => {
  it('needs a session', async () => {
    expect((await list()).status).toBe(401);
  });

  it('needs a whole sign-in: the access cookie alone is refused', async () => {
    await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);

    const res = await list(cookieOf(cookie, 'at'));

    expect(res.status).toBe(401);
    expect(res.body.devices).toBeUndefined();
  });

  it('is closed to an account whose email is not verified', async () => {
    await makeUser({ emailVerified: false });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect((await list(cookieHeader(res))).status).toBe(403);
  });

  it('lists this browser first, then the others, each with a browser and a system', async () => {
    await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    await signInFrom(FIREFOX_LINUX);
    const laptop = await signInFrom(CHROME_WINDOWS);

    const res = await list(laptop);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const devices = devicesOf(res);
    expect(devices).toHaveLength(3);
    expect(devices[0]).toMatchObject({ current: true, browser: 'Chrome', os: 'Windows' });
    expect(devices.slice(1).every((device) => !device.current)).toBe(true);
    // Newest first after this browser.
    expect(devices.slice(1).map((d) => [d.browser, d.os])).toEqual([
      ['Firefox', 'Linux'],
      ['Safari', 'iOS'],
    ]);
    // And the same list seen from the phone marks the phone.
    expect(devicesOf(await list(phone))[0]).toMatchObject({ current: true, browser: 'Safari' });
  });

  it('gives each device only a label, an address, a time and an id - never the raw agent, a hash or a token', async () => {
    const user = await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);
    await seedSession(user._id, { ip: '::ffff:10.0.0.7', userAgent: 'curl/8.4.0 secret-marker' });

    const res = await list(cookie);

    for (const device of devicesOf(res)) {
      expect(Object.keys(device).sort()).toEqual([
        'browser',
        'current',
        'id',
        'ip',
        'lastActiveAt',
        'os',
      ]);
    }
    const text = JSON.stringify(res.body);
    expect(text).not.toContain('secret-marker');
    expect(text).not.toContain('Mozilla');
    expect(text).not.toContain('tokenHash');
    expect(text).not.toContain(cookieOf(cookie, 'rt').split('=')[1]!);
    const seeded = devicesOf(res).find((device) => device.ip === '10.0.0.7');
    expect(seeded).toMatchObject({ browser: null, os: null, current: false });
  });

  it('keeps a device under the same id while its token is renewed, and lists it once', async () => {
    await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const phoneId = (await devicesOf(await list(phone)))[0]!.id;

    const renewed = await refresh(phone);
    expect(renewed.status).toBe(200);
    const phoneAfter = cookieHeader(renewed);

    const devices = devicesOf(await list(laptop));
    expect(devices).toHaveLength(2);
    expect(devices.filter((device) => device.id === phoneId)).toHaveLength(1);
    expect(devicesOf(await list(phoneAfter))[0]).toMatchObject({ id: phoneId, current: true });
  });

  it('lists a device once even while two of its rows are live (a renewal between its two writes)', async () => {
    const user = await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);
    const family = randomUUID();
    await seedSession(user._id, { familyId: family, userAgent: FIREFOX_LINUX });
    await seedSession(user._id, { familyId: family, userAgent: FIREFOX_LINUX });

    const devices = devicesOf(await list(cookie));

    expect(devices.filter((device) => device.id === family)).toHaveLength(1);
    expect(devices).toHaveLength(2);
  });

  it('does not list a sign-in that ended, was renewed, expired, or started before a password change', async () => {
    const user = await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);
    const ended = await seedSession(user._id);
    await RefreshSessionModel.updateOne({ _id: ended._id }, { $set: { revokedAt: new Date() } });
    await seedSession(user._id, { expiresAt: new Date(Date.now() - 1000) });
    await seedSession(user._id, { sessionVersion: 7 });
    await seedSession(user._id, { replacedByHash: 'a'.repeat(64) });
    const live = await seedSession(user._id);

    const devices = devicesOf(await list(cookie));

    expect(devices.map((device) => device.id).sort()).toEqual(
      [live.familyId, await familyOfCookie(cookie)].sort(),
    );
  });

  it("never lists another account's sign-ins", async () => {
    await makeUser();
    const stranger = await makeUser({ email: 'stranger@example.com' });
    await seedSession(stranger._id);
    await signInFrom(FIREFOX_LINUX, 'stranger@example.com');
    const cookie = await signInFrom(CHROME_WINDOWS);

    expect(devicesOf(await list(cookie))).toHaveLength(1);
  });

  it('is refused with a live-looking refresh token that started before the current sessionVersion', async () => {
    // The row is not revoked and not expired: only the version says it is over (a sign-in that was in
    // flight when the version moved, or a sweep that never finished). A fresh login supplies the access cookie.
    const user = await makeUser();
    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
    const fresh = await signInFrom(CHROME_WINDOWS);
    const oldToken = randomBytes(32).toString('base64url');
    await seedSession(user._id, { tokenHash: hashRefreshToken(oldToken), sessionVersion: 0 });

    const res = await list(`${cookieOf(fresh, 'at')}; rt=${oldToken}`);

    expect(res.status).toBe(401);
    expect(res.body.devices).toBeUndefined();
  });

  it('is refused when the refresh token belongs to another account', async () => {
    await makeUser();
    await makeUser({ email: 'stranger@example.com' });
    const mine = await signInFrom(CHROME_WINDOWS);
    const theirs = await signInFrom(FIREFOX_LINUX, 'stranger@example.com');

    const res = await list(`${cookieOf(mine, 'at')}; ${cookieOf(theirs, 'rt')}`);

    expect(res.status).toBe(401);
  });

  it('is refused once the refresh token was revoked (after signing out)', async () => {
    await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);
    await request(app).post('/api/auth/logout').set('Cookie', cookie);

    expect((await list(cookie)).status).toBe(401);
  });

  it('is refused with a refresh token that was already renewed', async () => {
    await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);
    expect((await refresh(cookie)).status).toBe(200);

    expect((await list(cookie)).status).toBe(401);
  });
});

describe('POST /api/auth/sessions/end', () => {
  it('needs a session', async () => {
    expect((await end(undefined, { id: randomUUID() })).status).toBe(401);
  });

  it('ends one other device, and only that one', async () => {
    const user = await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const tablet = await signInFrom(FIREFOX_LINUX);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const phoneId = await familyOfCookie(phone);

    const res = await end(laptop, { id: phoneId });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect((await refresh(phone)).status).toBe(401);
    // Not only its refresh token: the access token it holds stops at once, with minutes left on it (rule S9).
    expect((await me(phone)).status).toBe(401);
    expect((await refresh(tablet)).status).toBe(200);
    expect((await me(laptop)).status).toBe(200);
    // The laptop's token is renewed here, so its next call carries the new one.
    const renewed = await refresh(laptop);
    expect(renewed.status).toBe(200);
    expect(devicesOf(await list(cookieHeader(renewed))).map((device) => device.id)).not.toContain(
      phoneId,
    );
    await waitForAuditCount(
      { action: 'account.end_device', outcome: 'success', actorUserId: user._id },
      1,
    );
    const entry = await waitForAuditEntry({
      action: 'account.end_device',
      actorUserId: user._id,
    });
    expect(entry.metadata).toEqual({ familyId: phoneId });
  });

  it('ends every row of the device, whichever token its browser holds', async () => {
    const user = await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const phoneId = await familyOfCookie(phone);
    const renewed = cookieHeader(await refresh(phone));

    expect((await end(laptop, { id: phoneId })).status).toBe(200);

    expect((await refresh(renewed)).status).toBe(401);
    expect(
      await RefreshSessionModel.countDocuments({
        userId: user._id,
        familyId: phoneId,
        revokedAt: { $exists: false },
      }),
    ).toBe(0);
  });

  it('needs a whole sign-in: the access cookie alone ends nothing', async () => {
    const user = await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const phoneId = await familyOfCookie(phone);

    const res = await end(cookieOf(laptop, 'at'), { id: phoneId });

    expect(res.status).toBe(401);
    expect((await refresh(phone)).status).toBe(200);
    await waitForAuditCount(
      { action: 'account.end_device', outcome: 'failure', actorUserId: user._id },
      1,
    );
    const entry = await waitForAuditEntry({
      action: 'account.end_device',
      outcome: 'failure',
      actorUserId: user._id,
    });
    expect(entry.metadata).toEqual({ reason: 'no_refresh_token' });
  });

  it('refuses to end the device the request comes from, and ends nothing', async () => {
    await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const laptopId = await familyOfCookie(laptop);

    const res = await end(laptop, { id: laptopId });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CURRENT_DEVICE');
    expect((await me(laptop)).status).toBe(200);
    expect((await refresh(phone)).status).toBe(200);
    expect((await refresh(laptop)).status).toBe(200);
  });

  it('answers the same for a device that is already over, and writes the audit entry once', async () => {
    const user = await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const phoneId = await familyOfCookie(phone);

    expect((await end(laptop, { id: phoneId })).status).toBe(200);
    await waitForAuditCount(
      { action: 'account.end_device', outcome: 'success', actorUserId: user._id },
      1,
    );
    const again = await end(laptop, { id: phoneId });

    expect(again.status).toBe(200);
    expect(again.body).toEqual({ ok: true });
    // A marker written after the repeat: by the time it is there, a wrongly written entry would be too.
    await end(cookieOf(laptop, 'at'), { id: phoneId });
    await waitForAuditCount(
      { action: 'account.end_device', outcome: 'failure', actorUserId: user._id },
      1,
    );
    expect(
      await AuditLogModel.countDocuments({
        action: 'account.end_device',
        outcome: 'success',
        actorUserId: user._id,
      }),
    ).toBe(1);
  });

  it("answers the same for an id nobody has, and for one that is another account's - and ends nothing", async () => {
    await makeUser();
    const stranger = await makeUser({ email: 'stranger@example.com' });
    const theirs = await signInFrom(FIREFOX_LINUX, 'stranger@example.com');
    const theirsId = await familyOfCookie(theirs);
    const laptop = await signInFrom(CHROME_WINDOWS);

    const unknown = await end(laptop, { id: randomUUID() });
    const foreign = await end(laptop, { id: theirsId });

    expect(foreign.status).toBe(unknown.status);
    expect(foreign.body).toEqual(unknown.body);
    expect(foreign.status).toBe(200);
    expect((await refresh(theirs)).status).toBe(200);
    expect(
      await RefreshSessionModel.countDocuments({
        userId: stranger._id,
        revokedAt: { $exists: false },
      }),
    ).toBeGreaterThan(0);
  });

  it('is refused for a sign-in that started before a password change', async () => {
    const user = await makeUser();
    const laptop = await signInFrom(CHROME_WINDOWS);
    const phone = await signInFrom(SAFARI_IPHONE);
    const phoneId = await familyOfCookie(phone);
    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });

    expect((await end(laptop, { id: phoneId })).status).toBe(401);
  });

  it('is refused with a live-looking refresh token that started before the current sessionVersion, and ends nothing', async () => {
    const user = await makeUser();
    await UserModel.updateOne({ _id: user._id }, { $inc: { sessionVersion: 1 } });
    const fresh = await signInFrom(CHROME_WINDOWS);
    const phone = await signInFrom(SAFARI_IPHONE);
    const phoneId = await familyOfCookie(phone);
    const oldToken = randomBytes(32).toString('base64url');
    await seedSession(user._id, { tokenHash: hashRefreshToken(oldToken), sessionVersion: 0 });

    const res = await end(`${cookieOf(fresh, 'at')}; rt=${oldToken}`, { id: phoneId });

    expect(res.status).toBe(401);
    expect((await refresh(phone)).status).toBe(200);
    const entry = await waitForAuditEntry({
      action: 'account.end_device',
      outcome: 'failure',
      actorUserId: user._id,
    });
    expect(entry.metadata).toEqual({ reason: 'changed_meanwhile' });
  });

  it('ends every live row of the device, not only one of them', async () => {
    // Two live rows of one family: a renewal that wrote its new row and was cut off before retiring the old one.
    const user = await makeUser();
    const laptop = await signInFrom(CHROME_WINDOWS);
    const family = randomUUID();
    await seedSession(user._id, { familyId: family });
    await seedSession(user._id, { familyId: family });

    expect((await end(laptop, { id: family })).status).toBe(200);

    expect(
      await RefreshSessionModel.countDocuments({
        userId: user._id,
        familyId: family,
        revokedAt: { $exists: false },
      }),
    ).toBe(0);
  });

  describe('while the device is renewing its sign-in', () => {
    const liveRowsOf = (userId: Types.ObjectId, familyId: string) =>
      RefreshSessionModel.countDocuments({ userId, familyId, revokedAt: { $exists: false } });

    // `refresh` writes the new row first and only then retires the old one. Ending the device between those
    // two writes, or just before the first, must not leave the family with a live row.
    it.each([
      ['before the new row is written', 'create'],
      ['after the new row is written, before the old one is retired', 'findOneAndUpdate'],
    ] as const)('cannot come back when it is ended %s', async (_label, method) => {
      const user = await makeUser();
      const phone = await signInFrom(SAFARI_IPHONE);
      const laptop = await signInFrom(CHROME_WINDOWS);
      const phoneId = await familyOfCookie(phone);

      const original = RefreshSessionModel[method].bind(RefreshSessionModel) as unknown as (
        ...args: unknown[]
      ) => unknown;
      vi.spyOn(RefreshSessionModel, method).mockImplementationOnce(((...args: unknown[]) =>
        (async () => {
          expect((await end(laptop, { id: phoneId })).status).toBe(200);
          return original(...args);
        })()) as never);

      const renewing = await refresh(phone);

      expect(renewing.status).toBe(401);
      expect(await liveRowsOf(user._id, phoneId)).toBe(0);
      expect((await refresh(phone)).status).toBe(401);
    });
  });

  it('cannot be used by a sign-in that has just been signed out by "sign out all others"', async () => {
    await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const laptopId = await familyOfCookie(laptop);
    expect(
      (await request(app).post('/api/auth/sign-out-others').set('Cookie', phone).send({})).status,
    ).toBe(200);

    expect((await end(laptop, { id: laptopId })).status).toBe(401);
  });

  it.each([
    ['no id', {}],
    ['an id that is not one', { id: 'not-a-uuid' }],
    ['an empty id', { id: '' }],
    ['a number', { id: 7 }],
    ['an id in upper case', { id: randomUUID().toUpperCase() }],
    ['an extra field', { id: randomUUID(), userId: 'x' }],
  ])('refuses %s', async (_label, body) => {
    await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);

    const res = await end(cookie, body);

    expect(res.status).toBe(400);
  });

  it('refuses a body that is not JSON', async () => {
    await makeUser();
    const cookie = await signInFrom(CHROME_WINDOWS);

    const res = await request(app)
      .post('/api/auth/sessions/end')
      .set('Cookie', cookie)
      .type('form')
      .send(`id=${randomUUID()}`);

    expect(res.status).toBe(415);
  });
});

describe('an account with documents still to accept', () => {
  it('can see its devices and end one - they are its own security, not the product', async () => {
    await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);
    const pending = await me(laptop);
    expect(pending.body.user.legalPending).toEqual(['terms', 'privacy']);

    expect(devicesOf(await list(laptop))).toHaveLength(2);
    expect((await end(laptop, { id: await familyOfCookie(phone) })).status).toBe(200);
    expect((await refresh(phone)).status).toBe(401);
  });
});

describe('the password', () => {
  it('ends every device, and the list shows only the browser that changed it', async () => {
    await makeUser();
    const phone = await signInFrom(SAFARI_IPHONE);
    const laptop = await signInFrom(CHROME_WINDOWS);

    const changed = await request(app)
      .post('/api/account/password')
      .set('Cookie', laptop)
      .send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(changed.status).toBe(200);

    expect((await list(phone)).status).toBe(401);
    expect(devicesOf(await list(cookieHeader(changed)))).toHaveLength(1);
  });
});
