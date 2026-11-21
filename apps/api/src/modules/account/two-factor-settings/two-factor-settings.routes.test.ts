import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createLetterMailer } from '../../../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  giveBackupCodesTo,
  totpNow,
  useMemoryMongo,
  waitForAuditEntry,
  acceptedLegalFlags,
} from '../../../test/helpers.js';
import { createAuthService, MAX_FAILED_LOGINS } from '../../auth/auth.service.js';
import { hashPassword, verifyPassword } from '../../auth/password/password.js';
import { RefreshSessionModel } from '../../auth/session/refresh-session.model.js';
import { generateTotpSecret } from '../../auth/two-factor/totp.js';
import { createTwoFactorService } from '../../auth/two-factor/two-factor.service.js';
import { UserModel } from '../../users/user.model.js';
import { createTwoFactorSettingsService } from './two-factor-settings.service.js';

useMemoryMongo();

const env = createTestEnv();
const logger = createTestLogger(env);
const mailer = createMemoryMailer();
const app = createApp({ env, logger, isDatabaseConnected: () => true, mailer });
const letters = createLetterMailer({ mailer, webAppUrl: env.WEB_APP_URL });
const twoFactor = createTwoFactorService({ env, logger, mailer: letters });

afterEach(() => {
  mailer.clear();
  mailer.failWith(null);
});

const PASSWORD = 'correct horse battery staple';
const NEW_PASSWORD = 'a brand new passphrase 42';
const PASSWORD_HASH = await hashPassword(PASSWORD);
const EMAIL = 'admin@example.com';

const makeAdmin = (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: EMAIL,
    displayName: 'Admin',
    passwordHash: PASSWORD_HASH,
    emailVerified: true,
    role: 'admin',
    ...acceptedLegalFlags(),
    ...overrides,
  });

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const sessions = createAuthService({ env, logger });
/** A signed-in browser for this account, made without a code: the tests of the codes spend their own. */
const browserFor = async (id: string): Promise<string> => {
  const user = (await UserModel.findById(id))!;
  const tokens = await sessions.issueSession(user, { ip: undefined, userAgent: undefined });
  return `at=${tokens.accessToken}; rt=${tokens.refreshToken}`;
};

const post = (path: string, cookie: string, body: unknown) =>
  request(app)
    .post(path)
    .set('Cookie', cookie)
    .send(body as object);
const setup = (cookie: string, body: unknown = { currentPassword: PASSWORD }) =>
  post('/api/account/2fa/setup', cookie, body);
const enable = (cookie: string, code: unknown) => post('/api/account/2fa/enable', cookie, { code });
const disable = (cookie: string, body: unknown) => post('/api/account/2fa/disable', cookie, body);
const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);

/** Sets up and returns the secret the "app" holds. */
const startSetup = async (cookie: string): Promise<string> => {
  const res = await setup(cookie);
  expect(res.status).toBe(200);
  // The mail about a setup STARTING is its own test; the rest count the mails of what comes after.
  mailer.clear();
  return res.body.secret as string;
};

const fieldsOf = (id: string) =>
  UserModel.findById(id).select(
    '+passwordHash +twoFactorSecret +twoFactorPendingSecret +twoFactorPendingUntil +twoFactorLastStep +twoFactorFailedCount +failedLoginCount +twoFactorBackupCodes',
  );

const wrongCode = (secret: string): string =>
  totpNow(secret, 0) === '000000' ? '111111' : '000000';

describe('POST /api/account/2fa/setup', () => {
  it('makes a secret and keeps it pending: nothing is on yet', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);

    const res = await setup(cookie);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const { secret, otpauthUrl } = res.body as { secret: string; otpauthUrl: string };
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    const url = new URL(otpauthUrl);
    expect(url.protocol).toBe('otpauth:');
    expect(url.searchParams.get('secret')).toBe(secret);
    expect(decodeURIComponent(url.pathname)).toContain(EMAIL);

    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorEnabled).toBe(false);
    expect(row!.twoFactorSecret).toBeUndefined();
    expect(row!.twoFactorPendingUntil!.getTime()).toBeGreaterThan(Date.now());
    // What is stored is sealed, and opens to the secret that was shown - for this account only.
    expect(JSON.stringify(row!.twoFactorPendingSecret)).not.toContain(secret);
    expect(twoFactor.open(admin._id, row!.twoFactorPendingSecret!)).toBe(secret);
    // Nothing about the session moved.
    expect((await me(cookie)).status).toBe(200);
    // The owner hears the moment a setup STARTS - anyone with the password can get this far.
    await vi.waitFor(() => expect(mailer.sent).toHaveLength(1));
    expect(mailer.sent[0]!.to).toBe(EMAIL);
    expect(mailer.sent[0]!.subject).toBe('התחילו להגדיר אימות דו-שלבי בחשבון שלך');
    expect(JSON.stringify(mailer.sent)).not.toContain(secret);
    const entry = await waitForAuditEntry({
      action: 'account.two_factor_setup',
      outcome: 'success',
    });
    expect(entry.actorUserId?.toString()).toBe(admin.id);
    expect(JSON.stringify(entry)).not.toContain(secret);
  });

  it('replaces a secret that was never confirmed', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const first = await startSetup(cookie);
    const second = await startSetup(cookie);
    expect(second).not.toBe(first);

    // The code of the first secret no longer opens anything.
    const stale = await enable(cookie, totpNow(first));
    expect(stale.status).toBe(400);
    expect(stale.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect((await enable(cookie, totpNow(second))).status).toBe(200);
  });

  it('wants the current password, and a wrong one counts against the password lock', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);

    const res = await setup(cookie, { currentPassword: 'not the password at all' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorPendingSecret).toBeUndefined();
    expect(row!.failedLoginCount).toBe(1);
  });

  it('is locked out with the password: five wrong ones, then even the right one is refused', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      expect((await setup(cookie, { currentPassword: 'nope nope nope' })).status).toBe(400);
    }

    const res = await setup(cookie);

    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect((await fieldsOf(admin.id))!.twoFactorPendingSecret).toBeUndefined();
  });

  it('is open to a regular user too: backup codes cover a lost phone', async () => {
    const user = await makeAdmin({ role: 'user' });
    const cookie = await browserFor(user.id);

    const res = await setup(cookie);

    expect(res.status).toBe(200);
    expect((await fieldsOf(user.id))!.twoFactorPendingSecret).toBeDefined();
  });

  it('refuses an account that already has it on', async () => {
    const admin = await makeAdmin();
    await enableTwoFactorFor(admin._id, env);
    const cookie = await browserFor(admin.id);

    const res = await setup(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TWO_FACTOR_ALREADY_ON');
  });

  it('has nothing to ask a Google-only account for, and sets nothing up', async () => {
    const admin = await makeAdmin({ passwordHash: undefined, googleId: 'google-sub-1' });
    const cookie = await browserFor(admin.id);

    const res = await setup(cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_PASSWORD');
    expect((await fieldsOf(admin.id))!.twoFactorPendingSecret).toBeUndefined();
  });

  it('wants a session, a verified email and a body it knows', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);

    expect((await request(app).post('/api/account/2fa/setup').send({})).status).toBe(401);
    expect((await setup(cookie, {})).status).toBe(400);
    expect((await setup(cookie, { currentPassword: PASSWORD, role: 'admin' })).status).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/account/2fa/setup')
          .set('Cookie', cookie)
          .type('text')
          .send('x')
      ).status,
    ).toBe(415);

    await UserModel.updateOne({ _id: admin._id }, { $set: { emailVerified: false } });
    const unverified = await setup(cookie);
    expect(unverified.status).toBe(403);
    expect(unverified.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });
});

describe('POST /api/account/2fa/enable', () => {
  it('turns it on, ends every session and gives this browser a new one', async () => {
    const admin = await makeAdmin();
    const here = await browserFor(admin.id);
    const elsewhere = await browserFor(admin.id);
    const secret = await startSetup(here);

    const res = await enable(here, totpNow(secret));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: EMAIL, twoFactorEnabled: true });
    expect(JSON.stringify(res.body)).not.toContain(secret);
    // Ten codes, once, in the answer; the database holds only their hashes.
    expect(res.headers['cache-control']).toContain('no-store');
    const codes = res.body.backupCodes as string[];
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    const stored = (await fieldsOf(admin.id))!.twoFactorBackupCodes ?? [];
    expect(stored).toHaveLength(10);
    for (const code of codes) {
      expect(JSON.stringify(stored)).not.toContain(code.replace('-', ''));
    }

    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorEnabled).toBe(true);
    expect(twoFactor.open(admin._id, row!.twoFactorSecret!)).toBe(secret);
    expect(row!.twoFactorPendingSecret).toBeUndefined();
    expect(row!.twoFactorPendingUntil).toBeUndefined();
    // The code that proved the setup is spent: it cannot be used again for anything.
    expect(row!.twoFactorLastStep).toBeGreaterThan(0);

    // Every session from before is dead - this browser's old cookies and the other one's...
    expect((await me(here)).status).toBe(401);
    expect((await me(elsewhere)).status).toBe(401);
    expect((await request(app).post('/api/auth/refresh').set('Cookie', elsewhere)).status).toBe(
      401,
    );
    // ...and the new cookies of this browser work.
    const fresh = cookieHeader(res);
    expect((await me(fresh)).status).toBe(200);
    expect(
      await RefreshSessionModel.countDocuments({
        userId: admin._id,
        revokedAt: { $exists: false },
      }),
    ).toBe(1);

    const entry = await waitForAuditEntry({
      action: 'account.two_factor_enable',
      outcome: 'success',
    });
    expect(entry.actorUserId?.toString()).toBe(admin.id);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.to).toBe(EMAIL);
    expect(mailer.sent[0]!.subject).toBe('האימות הדו-שלבי הופעל');
    expect(JSON.stringify(mailer.sent)).not.toContain(secret);
  });

  it('refuses a wrong code and keeps the setup waiting for the right one', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const secret = await startSetup(cookie);

    const bad = await enable(cookie, wrongCode(secret));

    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorEnabled).toBe(false);
    expect(row!.twoFactorPendingSecret).toBeDefined();
    expect(mailer.sent).toHaveLength(0);
    expect((await me(cookie)).status).toBe(200);
    expect((await enable(cookie, totpNow(secret))).status).toBe(200);
  });

  it('locks the codes after the allowance of wrong ones', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const secret = await startSetup(cookie);
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      expect((await enable(cookie, wrongCode(secret))).status).toBe(400);
    }

    const res = await enable(cookie, totpNow(secret));

    expect(res.status).toBe(429);
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(false);
  });

  it('has nothing to confirm when no setup was started, or it has run out', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);

    const none = await enable(cookie, '123456');
    expect(none.status).toBe(409);
    expect(none.body.error.code).toBe('TWO_FACTOR_SETUP_EXPIRED');

    const secret = await startSetup(cookie);
    await UserModel.updateOne(
      { _id: admin._id },
      { $set: { twoFactorPendingUntil: new Date(Date.now() - 1) } },
    );
    const late = await enable(cookie, totpNow(secret));
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('TWO_FACTOR_SETUP_EXPIRED');
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(false);
  });

  it('is finished by a regular user, who then still has no admin routes', async () => {
    const user = await makeAdmin({ role: 'user' });
    const cookie = await browserFor(user.id);
    const secret = await startSetup(cookie);

    const res = await enable(cookie, totpNow(secret));

    expect(res.status).toBe(200);
    expect(res.body.backupCodes).toHaveLength(10);
    expect((await fieldsOf(user.id))!.twoFactorEnabled).toBe(true);
    const admin = await request(app).get('/api/admin/bots').set('Cookie', cookieHeader(res));
    expect(admin.status).toBe(403);
  });

  it('does not take a backup code where the first code of a setup is asked', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    await startSetup(cookie);

    const res = await enable(cookie, 'abcde-fghjk');

    expect(res.status).toBe(400);
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(false);
  });

  it('refuses an account that already has it on', async () => {
    const admin = await makeAdmin();
    await enableTwoFactorFor(admin._id, env);
    const cookie = await browserFor(admin.id);

    const res = await enable(cookie, '123456');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TWO_FACTOR_ALREADY_ON');
  });

  it('turns it on once however many requests present the code at the same moment', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const secret = await startSetup(cookie);
    const code = totpNow(secret);

    const results = await Promise.all([
      enable(cookie, code),
      enable(cookie, code),
      enable(cookie, code),
    ]);

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    const row = await UserModel.findById(admin.id).select('+sessionVersion');
    expect(row!.sessionVersion).toBe(1);
    expect(mailer.sent).toHaveLength(1);
  });

  it('still succeeds when the notice cannot be sent', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const secret = await startSetup(cookie);
    mailer.failWith(new Error('mail is down'));

    expect((await enable(cookie, totpNow(secret))).status).toBe(200);
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(true);
  });

  it('rejects a code that is not six digits before it looks at anything', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const secret = await startSetup(cookie);

    for (const code of ['', '12345', '1234567', 'abcdef', 123456]) {
      expect((await enable(cookie, code)).status).toBe(400);
    }
    expect((await fieldsOf(admin.id))!.twoFactorFailedCount).toBe(0);
    expect((await enable(cookie, totpNow(secret))).status).toBe(200);
  });
});

describe('POST /api/account/2fa/disable', () => {
  /** An admin with two-factor on and a browser signed in to it. */
  const protectedAdmin = async () => {
    const admin = await makeAdmin();
    const secret = await enableTwoFactorFor(admin._id, env);
    return { admin, secret, cookie: await browserFor(admin.id) };
  };

  it('turns it off with the password and a code, and ends every session', async () => {
    const { admin, secret, cookie } = await protectedAdmin();
    const elsewhere = await browserFor(admin.id);

    const res = await disable(cookie, { currentPassword: PASSWORD, code: totpNow(secret) });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ twoFactorEnabled: false });
    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorEnabled).toBe(false);
    expect(row!.twoFactorSecret).toBeUndefined();
    expect(row!.twoFactorPendingSecret).toBeUndefined();
    expect(row!.twoFactorLastStep).toBeUndefined();
    expect(row!.twoFactorBackupCodes ?? []).toHaveLength(0);
    expect((await me(cookie)).status).toBe(401);
    expect((await me(elsewhere)).status).toBe(401);
    expect((await me(cookieHeader(res))).status).toBe(200);
    // Only this browser's new session is left alive.
    expect(
      await RefreshSessionModel.countDocuments({
        userId: admin._id,
        revokedAt: { $exists: false },
      }),
    ).toBe(1);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.subject).toBe('האימות הדו-שלבי כובה');
    await waitForAuditEntry({ action: 'account.two_factor_disable', outcome: 'success' });
  });

  it('closes the admin routes the moment it is off', async () => {
    const { secret, cookie } = await protectedAdmin();
    expect((await request(app).get('/api/admin/bots').set('Cookie', cookie)).status).toBe(200);

    const res = await disable(cookie, { currentPassword: PASSWORD, code: totpNow(secret) });

    const after = await request(app).get('/api/admin/bots').set('Cookie', cookieHeader(res));
    expect(after.status).toBe(403);
    expect(after.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('wants the code as well: a right password alone turns nothing off', async () => {
    const { admin, cookie } = await protectedAdmin();

    expect((await disable(cookie, { currentPassword: PASSWORD })).status).toBe(400);
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(true);
    expect((await me(cookie)).status).toBe(200);
  });

  it('refuses a right password with a wrong code, and keeps it on', async () => {
    const { admin, secret, cookie } = await protectedAdmin();

    const res = await disable(cookie, { currentPassword: PASSWORD, code: wrongCode(secret) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(true);
    expect(mailer.sent).toHaveLength(0);
  });

  it('refuses a wrong password without spending the code', async () => {
    const { admin, secret, cookie } = await protectedAdmin();

    const res = await disable(cookie, {
      currentPassword: 'not the password at all',
      code: totpNow(secret),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorEnabled).toBe(true);
    expect(row!.twoFactorLastStep).toBeUndefined();
    expect(row!.twoFactorFailedCount).toBe(0);
  });

  it('refuses a code that was already used', async () => {
    const { admin, secret, cookie } = await protectedAdmin();
    const code = totpNow(secret);
    // Spend the code on something else first.
    expect(
      (
        await post('/api/account/password', cookie, {
          currentPassword: PASSWORD,
          newPassword: NEW_PASSWORD,
          twoFactorCode: code,
        })
      ).status,
    ).toBe(200);
    const fresh = await browserFor(admin.id);

    const res = await disable(fresh, { currentPassword: NEW_PASSWORD, code });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(true);
  });

  it('locks the codes after the allowance of wrong ones', async () => {
    const { admin, secret, cookie } = await protectedAdmin();
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      expect(
        (await disable(cookie, { currentPassword: PASSWORD, code: wrongCode(secret) })).status,
      ).toBe(400);
    }

    const res = await disable(cookie, { currentPassword: PASSWORD, code: totpNow(secret) });

    expect(res.status).toBe(429);
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(true);
  });

  it('has nothing to turn off when it is off', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);

    const res = await disable(cookie, { currentPassword: PASSWORD, code: '123456' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TWO_FACTOR_NOT_ON');
  });
});

describe('POST /api/account/2fa/backup-codes', () => {
  const regenerate = (cookie: string, body: unknown) =>
    post('/api/account/2fa/backup-codes', cookie, body);
  const protectedUser = async () => {
    const user = await makeAdmin({ role: 'user' });
    const secret = await enableTwoFactorFor(user._id, env);
    const codes = await giveBackupCodesTo(user._id, env);
    return { user, secret, codes, cookie: await browserFor(user.id) };
  };

  it('replaces the whole set: new codes work, old ones do not, sessions stay', async () => {
    const { user, secret, codes, cookie } = await protectedUser();

    const res = await regenerate(cookie, { currentPassword: PASSWORD, code: totpNow(secret) });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    const fresh = res.body.backupCodes as string[];
    expect(fresh).toHaveLength(10);
    expect(fresh.some((code) => codes.includes(code))).toBe(false);
    expect((await fieldsOf(user.id))!.twoFactorBackupCodes).toHaveLength(10);
    // Nobody is signed out: nothing about who can sign in changed.
    expect((await me(cookie)).status).toBe(200);
    // The old set is dead; the new one lives (a code from it proves a disable).
    const old = await disable(cookie, { currentPassword: PASSWORD, code: codes[0] });
    expect(old.status).toBe(400);
    const next = await disable(cookie, { currentPassword: PASSWORD, code: fresh[0] });
    expect(next.status).toBe(200);
    await waitForAuditEntry({ action: 'account.two_factor_backup_codes', outcome: 'success' });
    expect(mailer.sent.some((m) => m.subject === 'נוצר סט חדש של קודי גיבוי')).toBe(true);
  });

  it('accepts a backup code as the second factor, and that code is spent too', async () => {
    const { user, codes, cookie } = await protectedUser();

    const res = await regenerate(cookie, { currentPassword: PASSWORD, code: codes[3] });

    expect(res.status).toBe(200);
    expect((await fieldsOf(user.id))!.twoFactorBackupCodes).toHaveLength(10);
  });

  it('wants the password: a wrong one changes nothing and spends no code', async () => {
    const { user, secret, codes, cookie } = await protectedUser();

    const res = await regenerate(cookie, {
      currentPassword: 'wrong password',
      code: totpNow(secret),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    const row = await fieldsOf(user.id);
    expect(row!.twoFactorBackupCodes).toHaveLength(10);
    expect(JSON.stringify(res.body)).not.toContain(codes[0]!);
  });

  it('refuses a wrong code and keeps the old set', async () => {
    const { user, secret, cookie } = await protectedUser();

    const res = await regenerate(cookie, { currentPassword: PASSWORD, code: wrongCode(secret) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect((await fieldsOf(user.id))!.twoFactorBackupCodes).toHaveLength(10);
  });

  it('has nothing to renew when two-factor is off', async () => {
    const user = await makeAdmin({ role: 'user' });
    const cookie = await browserFor(user.id);

    const res = await regenerate(cookie, { currentPassword: PASSWORD, code: '123456' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TWO_FACTOR_NOT_ON');
  });

  it('wants a session and a body it knows', async () => {
    const { cookie } = await protectedUser();
    expect((await regenerate('', { currentPassword: PASSWORD, code: '123456' })).status).toBe(401);
    const extra = await regenerate(cookie, { currentPassword: PASSWORD, code: '123456', x: 1 });
    expect(extra.status).toBe(400);
  });
});

describe('GET /api/account', () => {
  it('says how many backup codes are left, and nothing while two-factor is off', async () => {
    const user = await makeAdmin({ role: 'user' });
    const cookie = await browserFor(user.id);
    const off = await request(app).get('/api/account').set('Cookie', cookie);
    expect(off.body.backupCodesLeft).toBeNull();

    await enableTwoFactorFor(user._id, env);
    await giveBackupCodesTo(user._id, env);
    const on = await request(app).get('/api/account').set('Cookie', cookie);
    expect(on.body.backupCodesLeft).toBe(10);
    expect(JSON.stringify(on.body)).not.toContain('twoFactorBackupCodes');
  });
});

describe('a backup code, where a code is asked', () => {
  const protectedUser = async () => {
    const user = await makeAdmin({ role: 'user' });
    const secret = await enableTwoFactorFor(user._id, env);
    const codes = await giveBackupCodesTo(user._id, env);
    return { user, secret, codes, cookie: await browserFor(user.id) };
  };

  it('changes the password, once', async () => {
    const { codes, cookie } = await protectedUser();
    const change = (twoFactorCode: string) =>
      post('/api/account/password', cookie, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD,
        twoFactorCode,
      });

    const res = await change(codes[0]!);
    expect(res.status).toBe(200);
  });

  it('does not change the password with a code of another account', async () => {
    const { cookie } = await protectedUser();
    const stranger = await UserModel.create({
      email: 'other@example.com',
      displayName: 'Other',
      passwordHash: PASSWORD_HASH,
      emailVerified: true,
    });
    await enableTwoFactorFor(stranger._id, env);
    const theirs = await giveBackupCodesTo(stranger._id, env);

    const res = await post('/api/account/password', cookie, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
      twoFactorCode: theirs[0],
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
  });
});

describe('POST /api/account/password for an account with two-factor on', () => {
  const protectedAdmin = async () => {
    const admin = await makeAdmin();
    const secret = await enableTwoFactorFor(admin._id, env);
    return { admin, secret, cookie: await browserFor(admin.id) };
  };
  const change = (cookie: string, body: Record<string, unknown>) =>
    post('/api/account/password', cookie, {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
      ...body,
    });

  it('changes the password with a right code', async () => {
    const { admin, secret, cookie } = await protectedAdmin();

    const res = await change(cookie, { twoFactorCode: totpNow(secret) });

    expect(res.status).toBe(200);
    const row = await fieldsOf(admin.id);
    expect(await verifyPassword(row!.passwordHash!, NEW_PASSWORD)).toBe(true);
    expect((await me(cookie)).status).toBe(401);
    expect((await me(cookieHeader(res))).status).toBe(200);
  });

  it('asks for the code before anything is counted', async () => {
    const { admin, cookie } = await protectedAdmin();

    const res = await change(cookie, {});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TWO_FACTOR_CODE_REQUIRED');
    const row = await fieldsOf(admin.id);
    expect(await verifyPassword(row!.passwordHash!, PASSWORD)).toBe(true);
    expect(row!.failedLoginCount).toBe(0);
    expect(row!.twoFactorFailedCount).toBe(0);
  });

  it('refuses a right password with a wrong code, and leaves the password alone', async () => {
    const { admin, secret, cookie } = await protectedAdmin();

    const res = await change(cookie, { twoFactorCode: wrongCode(secret) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    const row = await fieldsOf(admin.id);
    expect(await verifyPassword(row!.passwordHash!, PASSWORD)).toBe(true);
    expect((await me(cookie)).status).toBe(200);
  });

  it('does not spend the code on a wrong password', async () => {
    const { admin, secret, cookie } = await protectedAdmin();

    const res = await change(cookie, {
      currentPassword: 'not the password at all',
      twoFactorCode: totpNow(secret),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INCORRECT_PASSWORD');
    expect((await fieldsOf(admin.id))!.twoFactorLastStep).toBeUndefined();
  });

  it('does not spend the code on a new password the rules refuse', async () => {
    const { admin, secret, cookie } = await protectedAdmin();

    const res = await change(cookie, {
      newPassword: `my-${EMAIL}-pass`,
      twoFactorCode: totpNow(secret),
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect((await fieldsOf(admin.id))!.twoFactorLastStep).toBeUndefined();
  });

  it('refuses a code that was already used', async () => {
    const { admin, secret, cookie } = await protectedAdmin();
    const code = totpNow(secret);
    expect((await change(cookie, { twoFactorCode: code })).status).toBe(200);
    const fresh = await browserFor(admin.id);

    const res = await post('/api/account/password', fresh, {
      currentPassword: NEW_PASSWORD,
      newPassword: 'yet another passphrase 7',
      twoFactorCode: code,
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    // The next code is fine.
    const next = await post('/api/account/password', fresh, {
      currentPassword: NEW_PASSWORD,
      newPassword: 'yet another passphrase 7',
      twoFactorCode: totpNow(secret, 1),
    });
    expect(next.status).toBe(200);
  });

  it('does not ask an account without two-factor for a code, and ignores one', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);

    expect((await change(cookie, {})).status).toBe(200);
    const again = await browserFor(admin.id);
    const res = await post('/api/account/password', again, {
      currentPassword: NEW_PASSWORD,
      newPassword: 'yet another passphrase 7',
      twoFactorCode: '000000',
    });
    expect(res.status).toBe(200);
  });
});

describe('an account written before the two-factor fields existed', () => {
  it('can still set it up and turn it on: a missing flag is "off", not "changed meanwhile"', async () => {
    const admin = await makeAdmin();
    // As an old document is: no flag, no counter - the defaults are only applied when it is read.
    await UserModel.collection.updateOne(
      { _id: admin._id },
      { $unset: { twoFactorEnabled: 1, twoFactorFailedCount: 1 } },
    );
    const cookie = await browserFor(admin.id);

    const secret = await startSetup(cookie);
    const res = await enable(cookie, totpNow(secret));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ twoFactorEnabled: true });
    expect((await fieldsOf(admin.id))!.twoFactorEnabled).toBe(true);
  });
});

describe('enable, when the pending secret is replaced while the code is being checked', () => {
  it('refuses, and promotes nothing', async () => {
    const admin = await makeAdmin();
    const cookie = await browserFor(admin.id);
    const first = await startSetup(cookie);
    const stranger = generateTotpSecret();

    // A second setup lands between the code being checked (against the first secret) and the write.
    const racing: typeof twoFactor = {
      ...twoFactor,
      checkSetupCode: async (...args) => {
        const step = await twoFactor.checkSetupCode(...args);
        await UserModel.updateOne(
          { _id: admin._id },
          { $set: { twoFactorPendingSecret: twoFactor.seal(admin._id, stranger) } },
        );
        return step;
      },
    };
    const service = createTwoFactorSettingsService({
      logger,
      mailer: letters,
      sessions,
      twoFactor: racing,
    });

    await expect(
      service.enable(admin.id, { code: totpNow(first) }, { ip: undefined, userAgent: undefined }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_CHANGED' });

    const row = await fieldsOf(admin.id);
    expect(row!.twoFactorEnabled).toBe(false);
    expect(row!.twoFactorSecret).toBeUndefined();
    expect(twoFactor.open(admin._id, row!.twoFactorPendingSecret!)).toBe(stranger);
  });
});
