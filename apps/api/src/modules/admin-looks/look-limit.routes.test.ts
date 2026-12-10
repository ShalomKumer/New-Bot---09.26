import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { UserModel } from '../users/user.model.js';
import { ADMIN_LOOK_BUDGET, COUNTED_LOOK_ACTIONS } from './admin-looks.constants.js';

useMemoryMongo();

const testEnv = createTestEnv();
const PASSWORD = 'correct horse battery staple';
const logger = createTestLogger(testEnv);

/** The people are made on an app under test settings, where the limits are off. */
const setupApp = createApp({ env: testEnv, logger, isDatabaseConnected: () => true });
/**
 * The same site with its limits ON, the settings of a real server: a test of a limit runs under them. A new one for each test, so the
 * counts of one test (the budget, and the global limit of 300 for an address) are never the next one's.
 */
let limitedApp = createApp({ env: testEnv, logger, isDatabaseConnected: () => true });
beforeEach(() => {
  limitedApp = createApp({
    env: { ...testEnv, NODE_ENV: 'development' },
    logger,
    isDatabaseConnected: () => true,
  });
});

const cookieOf = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

let made = 0;
/** An account that is an admin; with two-factor on unless said otherwise. */
const makeAdmin = async (twoFactor = true) => {
  made += 1;
  const res = await request(setupApp)
    .post('/api/auth/register')
    .send({
      email: `look-admin-${String(made)}@example.com`,
      password: PASSWORD,
      displayName: 'Look admin',
      legal: ACCEPTED_LEGAL,
    });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true, role: 'admin' } });
  if (twoFactor) await enableTwoFactorFor(userId, testEnv);
  return { cookie: cookieOf(res), userId };
};

const get = (cookie: string, path: string) => request(limitedApp).get(path).set('Cookie', cookie);

/** An id the database could have made: the look at it is a miss, and a miss is a look that is recorded and counted. */
const NO_ONE = '65f1a2b3c4d5e6f708192a3b';

describe('the budget of the operator’s looks at people', () => {
  it('is one count for every window on people, so switching windows gains nothing', async () => {
    const admin = await makeAdmin();
    // 100 looks in all, spread over the five windows (bot numbers has its own limit of 60 on top: 10 here).
    const spend: ReadonlyArray<readonly [string, number]> = [
      ['/api/admin/consents', 30],
      ['/api/admin/users', 25],
      ['/api/admin/audit', 20],
      ['/api/admin/messages', 15],
      [`/api/admin/bot-numbers/${NO_ONE}`, 10],
    ];
    expect(spend.reduce((sum, [, n]) => sum + n, 0)).toBe(ADMIN_LOOK_BUDGET);
    for (const [path, times] of spend) {
      for (let i = 0; i < times; i += 1) {
        const res = await get(admin.cookie, path);
        expect([200, 404]).toContain(res.status);
      }
    }
    // The next look is refused whichever window it is in, and the answer is a code with no text of the server.
    for (const [path] of spend) {
      const refused = await get(admin.cookie, path);
      expect(refused.status).toBe(429);
      expect(refused.body.error.code).toBe('TOO_MANY_REQUESTS');
    }
  }, 120_000);

  it('records nothing for a look that was refused', async () => {
    const admin = await makeAdmin();
    for (let i = 0; i < ADMIN_LOOK_BUDGET; i += 1) {
      expect((await get(admin.cookie, '/api/admin/consents')).status).toBe(200);
    }
    const before = await AuditLogModel.countDocuments({ actorUserId: admin.userId });
    const refused = await get(admin.cookie, '/api/admin/users');
    expect(refused.status).toBe(429);
    expect(await AuditLogModel.countDocuments({ actorUserId: admin.userId })).toBe(before);
    expect(await AuditLogModel.countDocuments({ action: 'admin.users_list' })).toBe(0);
  }, 120_000);

  it('is the account’s own: another admin has a budget of their own', async () => {
    const spent = await makeAdmin();
    const other = await makeAdmin();
    for (let i = 0; i < ADMIN_LOOK_BUDGET; i += 1) {
      await get(spent.cookie, '/api/admin/consents');
    }
    expect((await get(spent.cookie, '/api/admin/consents')).status).toBe(429);
    expect((await get(other.cookie, '/api/admin/consents')).status).toBe(200);
  }, 120_000);

  it('never counts a request that the gate refused, so a stranger cannot spend an admin’s budget', async () => {
    // An admin WITHOUT two-factor is refused by `requireRole` on every route: more than the budget of refusals is never a 429.
    const noSecondFactor = await makeAdmin(false);
    for (let i = 0; i < ADMIN_LOOK_BUDGET + 5; i += 1) {
      expect((await get(noSecondFactor.cookie, '/api/admin/consents')).status).toBe(403);
    }
    // ... and once two-factor is on, the first look is the first look of the budget.
    await enableTwoFactorFor(noSecondFactor.userId, testEnv);
    expect((await get(noSecondFactor.cookie, '/api/admin/consents')).status).toBe(200);
  }, 120_000);

  it('does not count the bar’s number of what waits, which the page asks on every navigation', async () => {
    const admin = await makeAdmin();
    for (let i = 0; i < ADMIN_LOOK_BUDGET; i += 1) {
      await get(admin.cookie, '/api/admin/consents');
    }
    expect((await get(admin.cookie, '/api/admin/consents')).status).toBe(429);
    const waiting = await get(admin.cookie, '/api/admin/messages/waiting');
    expect(waiting.status).toBe(200);
    expect(typeof waiting.body.count).toBe('number');
  }, 120_000);
});

describe('the looks the alarm counts', () => {
  it('are exactly what the windows on people write to the security log: a new look cannot slip past the alarm', async () => {
    const admin = await makeAdmin();
    const message = await ContactMessageModel.create({
      email: 'visitor@example.com',
      topic: 'account',
      message: 'לא קיבלתי את המייל לאימות הכתובת',
    });
    // One real look through every window, on the app whose limits are off.
    for (const path of [
      '/api/admin/users',
      `/api/admin/users/${admin.userId}`,
      `/api/admin/bot-numbers/${admin.userId}`,
      '/api/admin/audit',
      '/api/admin/consents',
      '/api/admin/messages',
      `/api/admin/messages/${message._id.toString()}`,
    ]) {
      const res = await request(setupApp).get(path).set('Cookie', admin.cookie);
      expect(res.status, path).toBe(200);
    }
    const written = (await AuditLogModel.distinct('action', { actorUserId: admin.userId })).filter(
      (action: string) => action.startsWith('admin.'),
    );
    // Every look is counted by the alarm, but the consents report, which holds counts and names nobody.
    expect([...written].sort()).toEqual([...COUNTED_LOOK_ACTIONS, 'admin.consents_report'].sort());
  }, 60_000);
});
