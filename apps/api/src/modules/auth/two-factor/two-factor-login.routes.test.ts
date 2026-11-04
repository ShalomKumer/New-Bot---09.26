import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../app.js';
import {
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  forgetUsedCodes,
  giveBackupCodesTo,
  totpNow,
  useMemoryMongo,
  waitForAuditCount,
  waitForAuditEntry,
  ACCEPTED_LEGAL,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../../users/user.model.js';
import { MAX_FAILED_LOGINS } from '../password/lockout.js';
import { RefreshSessionModel } from '../session/refresh-session.model.js';
import { TwoFactorChallengeModel } from './challenge.model.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({ env, logger: createTestLogger(env), isDatabaseConnected: () => true });

const CREDENTIALS = { email: 'admin@example.com', password: 'correct horse battery staple' };

const cookiesOf = (res: request.Response): Record<string, string> => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return Object.fromEntries(list.map((c) => [c.split('=')[0]!, c]));
};

/** The `Cookie` request header a browser would send back for the cookies in a response. */
const cookieHeader = (res: request.Response, only?: string): string =>
  Object.entries(cookiesOf(res))
    .filter(([name]) => only === undefined || name === only)
    .map(([, c]) => c.split(';')[0]!)
    .join('; ');

const login = (body: Record<string, unknown> = CREDENTIALS) =>
  request(app).post('/api/auth/login').send(body);
const complete = (cookie: string, code: unknown) =>
  request(app).post('/api/auth/2fa').set('Cookie', cookie).send({ code });

/** An account with two-factor on. `secret` is what the authenticator app holds. */
const makeProtectedAccount = async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ ...CREDENTIALS, displayName: 'Admin', legal: ACCEPTED_LEGAL });
  const user = (await UserModel.findOne({ email: CREDENTIALS.email }))!;
  const secret = await enableTwoFactorFor(user._id, env);
  // Registering signed the person in; the tests count the sessions that signing in again makes.
  await RefreshSessionModel.deleteMany({});
  return { user, secret };
};

/** Signs in with the password and returns the challenge cookie the browser would hold. */
const startChallenge = async (): Promise<string> => {
  const res = await login();
  expect(res.status).toBe(200);
  return cookieHeader(res, 'tf');
};

describe('POST /api/auth/login for an account with two-factor on', () => {
  it('answers a right password with a challenge and no session', async () => {
    const { user } = await makeProtectedAccount();

    const res = await login();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ twoFactorRequired: true });
    const cookies = cookiesOf(res);
    expect(cookies['at']).toBeUndefined();
    expect(cookies['rt']).toBeUndefined();
    expect(cookies['tf']).toMatch(/HttpOnly/);
    expect(cookies['tf']).toMatch(/SameSite=Lax/);
    expect(cookies['tf']).toMatch(/Path=\/api\/auth(;|$)/);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(0);
    const row = (await UserModel.findById(user._id))!;
    // Signing in is not done: the time of it is stamped by the code.
    expect(row.lastLoginAt).toBeUndefined();
    const entry = await waitForAuditEntry({ action: 'auth.two_factor_challenge' });
    expect(entry.actorUserId?.toString()).toBe(user._id.toString());
  });

  it('answers a wrong password exactly as it does for any account', async () => {
    await makeProtectedAccount();

    const res = await login({ ...CREDENTIALS, password: 'not the password at all' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(cookiesOf(res)['tf']).toBeUndefined();
  });

  it('does not touch an account that has two-factor off', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ ...CREDENTIALS, displayName: 'Admin', legal: ACCEPTED_LEGAL });

    const res = await login();

    expect(res.body.user.email).toBe(CREDENTIALS.email);
    expect(cookiesOf(res)['at']).toBeDefined();
    expect(cookiesOf(res)['tf']).toBeUndefined();
  });
});

describe('POST /api/auth/2fa and the sign-in the browser already holds (iron rule S5)', () => {
  it('keeps it while the code is owed, and ends it when the code makes the new session', async () => {
    const since = new Date();
    const { secret } = await makeProtectedAccount();
    const other = await request(app).post('/api/auth/register').send({
      email: 'other@example.com',
      password: CREDENTIALS.password,
      displayName: 'Other',
      legal: ACCEPTED_LEGAL,
    });
    const held = cookieHeader(other);
    const me = (cookie: string) => request(app).get('/api/auth/me').set('Cookie', cookie);

    // The password is right, the code is not given yet: a half sign-in ends nothing.
    const half = await request(app).post('/api/auth/login').set('Cookie', held).send(CREDENTIALS);
    expect(half.status).toBe(200);
    expect((await me(held)).status).toBe(200);
    // A wrong code is a failed sign-in too.
    const wrong = totpNow(secret, 0) === '000000' ? '111111' : '000000';
    expect((await complete(`${cookieHeader(half, 'tf')}; ${held}`, wrong)).status).toBe(400);
    expect((await me(held)).status).toBe(200);

    const done = await complete(`${cookieHeader(half, 'tf')}; ${held}`, totpNow(secret));
    expect(done.status).toBe(200);
    expect((await me(held)).status).toBe(401);
    expect((await me(cookieHeader(done))).status).toBe(200);
    await waitForAuditCount({ action: 'auth.session_replaced', createdAt: { $gte: since } }, 1);
  });
});

describe('POST /api/auth/2fa', () => {
  it('turns the challenge and a right code into a session', async () => {
    const { user, secret } = await makeProtectedAccount();
    const challenge = await startChallenge();

    const res = await complete(challenge, totpNow(secret));

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: CREDENTIALS.email, twoFactorEnabled: true });
    const cookies = cookiesOf(res);
    expect(cookies['at']).toMatch(/HttpOnly/);
    expect(cookies['rt']).toMatch(/Path=\/api\/auth/);
    // The challenge cookie is cleared (expired in the past).
    expect(cookies['tf']).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(JSON.stringify(res.body)).not.toContain(secret);

    const me = await request(app).get('/api/auth/me').set('Cookie', cookieHeader(res, 'at'));
    expect(me.status).toBe(200);
    expect((await UserModel.findById(user._id))!.lastLoginAt).toBeInstanceOf(Date);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(1);
    const entry = await waitForAuditEntry({ action: 'auth.two_factor_login', outcome: 'success' });
    expect(entry.actorUserId?.toString()).toBe(user._id.toString());
  });

  it('spends the challenge: the same cookie is no good a second time', async () => {
    const { secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    expect((await complete(challenge, totpNow(secret))).status).toBe(200);

    const again = await complete(challenge, totpNow(secret, 1));

    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('SIGN_IN_EXPIRED');
    expect(cookiesOf(again)['at']).toBeUndefined();
  });

  it('does not even look at the code of a challenge that is spent', async () => {
    const { user, secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    expect((await complete(challenge, totpNow(secret))).status).toBe(200);

    const wrong = totpNow(secret, 0) === '000000' ? '111111' : '000000';
    for (let i = 0; i < MAX_FAILED_LOGINS + 2; i += 1) {
      expect((await complete(challenge, wrong)).body.error.code).toBe('SIGN_IN_EXPIRED');
    }

    // A dead cookie is no way to burn the account's allowance of guesses.
    const row = await UserModel.findById(user._id).select('+twoFactorFailedCount');
    expect(row!.twoFactorFailedCount).toBe(0);
  });

  it('gives one session to a challenge that two codes race for', async () => {
    const { user, secret } = await makeProtectedAccount();
    const challenge = await startChallenge();

    // Two different right codes (two time steps), sent at the same moment.
    const results = await Promise.all([
      complete(challenge, totpNow(secret, -1)),
      complete(challenge, totpNow(secret, 0)),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await RefreshSessionModel.countDocuments({ userId: user._id })).toBe(1);
  });

  it('refuses a wrong code and lets the same challenge try again', async () => {
    const { secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    const wrong = totpNow(secret, 0) === '000000' ? '111111' : '000000';

    const bad = await complete(challenge, wrong);

    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    expect(cookiesOf(bad)['at']).toBeUndefined();
    expect(cookiesOf(bad)['tf']).toBeUndefined();
    expect((await complete(challenge, totpNow(secret))).status).toBe(200);
  });

  it('refuses a code that was already used, even for a new challenge', async () => {
    const { user, secret } = await makeProtectedAccount();
    const code = totpNow(secret);
    expect((await complete(await startChallenge(), code)).status).toBe(200);

    const replay = await complete(await startChallenge(), code);

    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    // ...and it is fine once the used steps are forgotten (it is the code that was refused).
    await forgetUsedCodes(user._id);
    expect((await complete(await startChallenge(), code)).status).toBe(200);
  });

  it.each([
    ['no cookie at all', undefined],
    ['a cookie that is not a token', 'tf=not-a-token'],
    ['a cookie that looks like a token but is unknown', `tf=${'A'.repeat(43)}`],
  ])('answers %s like any other dead challenge', async (_label, cookie) => {
    await makeProtectedAccount();
    const req = request(app).post('/api/auth/2fa');
    if (cookie !== undefined) req.set('Cookie', cookie);

    const res = await req.send({ code: '123456' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SIGN_IN_EXPIRED');
    expect(cookiesOf(res)['at']).toBeUndefined();
  });

  it('refuses a challenge that has expired', async () => {
    const { secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    await TwoFactorChallengeModel.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });

    const res = await complete(challenge, totpNow(secret));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SIGN_IN_EXPIRED');
    // A dead challenge looks at nothing: no guess counted, no code spent.
    const row = await UserModel.findOne({ email: CREDENTIALS.email }).select(
      '+twoFactorFailedCount +twoFactorLastStep',
    );
    expect(row!.twoFactorFailedCount).toBe(0);
    expect(row!.twoFactorLastStep).toBeUndefined();
  });

  it.each([
    [
      'the password changed since',
      (id: unknown) => UserModel.updateOne({ _id: id }, { $inc: { sessionVersion: 1 } }),
    ],
    [
      'the account was suspended since',
      (id: unknown) => UserModel.updateOne({ _id: id }, { $set: { status: 'suspended' } }),
    ],
    [
      'two-factor was turned off since',
      (id: unknown) => UserModel.updateOne({ _id: id }, { $set: { twoFactorEnabled: false } }),
    ],
  ])('refuses a challenge when %s', async (_label, change) => {
    const { user, secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    await change(user._id);

    const res = await complete(challenge, totpNow(secret));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('SIGN_IN_EXPIRED');
    expect(cookiesOf(res)['at']).toBeUndefined();
  });

  it('locks the codes after the allowance of wrong ones, and a right password does not undo it', async () => {
    const { secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    const wrong = totpNow(secret, 0) === '000000' ? '111111' : '000000';
    for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
      expect((await complete(challenge, wrong)).status).toBe(400);
    }

    const locked = await complete(challenge, totpNow(secret));
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(cookiesOf(locked)['at']).toBeUndefined();

    // The password is still fine, and still gets a challenge - but the code stays locked.
    const fresh = await startChallenge();
    expect((await complete(fresh, totpNow(secret))).status).toBe(429);
  });

  it(
    `checks only ${String(MAX_FAILED_LOGINS)} of the codes that all arrive at the same moment`,
    { timeout: 20_000 },
    async () => {
      const { secret } = await makeProtectedAccount();
      const challenge = await startChallenge();
      const wrong = totpNow(secret, 0) === '000000' ? '111111' : '000000';

      const results = await Promise.all(
        Array.from({ length: 20 }, () => complete(challenge, wrong)),
      );

      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 400)).toHaveLength(MAX_FAILED_LOGINS);
      expect(statuses.filter((s) => s === 429)).toHaveLength(20 - MAX_FAILED_LOGINS);
    },
  );

  it('writes the refusals to the audit log, without the code', async () => {
    const { user, secret } = await makeProtectedAccount();
    const challenge = await startChallenge();
    const wrong = totpNow(secret, 0) === '000000' ? '111111' : '000000';
    await complete(challenge, wrong);

    // This account's entry only: the audit log is written without being awaited, so the refusals of
    // the test before this one can still land - after the database was cleaned - and look the same.
    const entry = await waitForAuditEntry({
      action: 'auth.two_factor_login',
      outcome: 'failure',
      actorUserId: user._id,
    });

    expect(entry.metadata).toEqual({ reason: 'wrong_code' });
    const all = JSON.stringify(await AuditLogModel.find().lean());
    expect(all).not.toContain(wrong);
    expect(all).not.toContain(secret);
  });

  it.each([
    ['no code', {}],
    ['a code that is not digits', { code: 'abcdef' }],
    ['five digits', { code: '12345' }],
    ['seven digits', { code: '1234567' }],
    ['a number', { code: 123456 }],
    ['a field it does not accept', { code: '123456', userId: 'someone-else' }],
  ])('rejects %s before it looks at anything', async (_label, body) => {
    const { secret } = await makeProtectedAccount();
    const challenge = await startChallenge();

    const res = await request(app).post('/api/auth/2fa').set('Cookie', challenge).send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    // Nothing was counted against the code lock.
    expect((await complete(challenge, totpNow(secret))).status).toBe(200);
  });

  describe('with a backup code', () => {
    it('signs in, spends the code, and the same code is no good for a new challenge', async () => {
      const { user } = await makeProtectedAccount();
      const [first] = await giveBackupCodesTo(user._id, env);

      const res = await complete(await startChallenge(), first!);

      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ email: CREDENTIALS.email });
      const row = await UserModel.findById(user._id).select('+twoFactorBackupCodes');
      expect(row!.twoFactorBackupCodes).toHaveLength(9);
      const again = await complete(await startChallenge(), first!);
      expect(again.status).toBe(400);
      expect(again.body.error.code).toBe('INVALID_TWO_FACTOR_CODE');
    });

    it('takes it in capitals, with spaces and no dash', async () => {
      const { user } = await makeProtectedAccount();
      const codes = await giveBackupCodesTo(user._id, env);
      const typed = ` ${codes[0]!.toUpperCase().replace('-', ' ')} `;

      expect((await complete(await startChallenge(), typed)).status).toBe(200);
    });

    it('gives one session to a challenge that two backup codes race for', async () => {
      const { user } = await makeProtectedAccount();
      const codes = await giveBackupCodesTo(user._id, env);
      const challenge = await startChallenge();

      const results = await Promise.all([
        complete(challenge, codes[0]!),
        complete(challenge, codes[1]!),
      ]);

      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    });

    it('is counted on the code lock: five wrong ones close even the right backup code', async () => {
      const { user } = await makeProtectedAccount();
      const [good] = await giveBackupCodesTo(user._id, env);
      const challenge = await startChallenge();
      for (let i = 0; i < MAX_FAILED_LOGINS; i += 1) {
        expect((await complete(challenge, 'aaaaa-bbbbb')).status).toBe(400);
      }

      const res = await complete(challenge, good!);

      expect(res.status).toBe(429);
      expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    });

    it('writes the refusal to the audit log, without the code', async () => {
      const { user } = await makeProtectedAccount();
      await complete(await startChallenge(), 'aaaaa-bbbbb');

      // This account's entry only: the test before this one ends on a locked refusal that is still
      // being written when the database is cleaned, and it must not be taken for this one.
      const entry = await waitForAuditEntry({
        action: 'auth.two_factor_login',
        outcome: 'failure',
        actorUserId: user._id,
      });

      expect(entry.metadata).toEqual({ reason: 'wrong_code' });
      expect(JSON.stringify(await AuditLogModel.find().lean())).not.toContain('aaaaa');
    });
  });

  it('accepts the code with spaces around it', async () => {
    const { secret } = await makeProtectedAccount();
    const challenge = await startChallenge();

    expect((await complete(challenge, ` ${totpNow(secret)} `)).status).toBe(200);
  });

  it('wants JSON', async () => {
    const res = await request(app).post('/api/auth/2fa').type('text').send('code=123456');
    expect(res.status).toBe(415);
  });
});

describe('POST /api/auth/logout', () => {
  it('drops a challenge cookie too', async () => {
    await makeProtectedAccount();
    const challenge = await startChallenge();

    const res = await request(app).post('/api/auth/logout').set('Cookie', challenge);

    expect(cookiesOf(res)['tf']).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});
