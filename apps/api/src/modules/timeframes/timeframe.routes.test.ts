import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TIMEFRAMES } from '@app/shared';
import { createApp } from '../../app.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { TIMEFRAME_LIST_ID, TimeframeListModel } from './timeframe-list.model.js';
import { createFakeExchange } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const logger = createTestLogger(env);
const app = createApp({
  env,
  logger,
  isDatabaseConnected: () => true,
  exchangeAdapters: [createFakeExchange().adapter],
});

const PASSWORD = 'correct horse battery staple';

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string, role?: 'admin', twoFactor = true) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Shalom', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne(
    { _id: userId },
    { $set: { emailVerified: true, ...(role !== undefined ? { role } : {}) } },
  );
  // Admin routes want two-factor on (`requireRole`): the account is left the way the product leaves it.
  if (role === 'admin' && twoFactor) await enableTwoFactorFor(userId, env);
  return { cookie: cookieHeader(res), userId };
};

const registerAdmin = (email = 'admin@example.com') => registerUser(email, 'admin');
/** An admin who has not turned two-factor on: the role alone, what a stolen password gets. */
const registerAdminWithoutTwoFactor = (email = 'weak-admin@example.com') =>
  registerUser(email, 'admin', false);

const save = (cookie: string, body: unknown) =>
  request(app)
    .put('/api/admin/timeframes')
    .set('Cookie', cookie)
    .send(body as object);

const read = (cookie: string) => request(app).get('/api/admin/timeframes').set('Cookie', cookie);

/** The audit log writes in the background; the entry is waited for. */
const auditEntries = async (admin: string, count: number) => {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const entries = await AuditLogModel.find({
      action: 'bot.timeframes_saved',
      actorUserId: admin,
    })
      .sort({ createdAt: 1 })
      .lean();
    if (entries.length >= count) return entries;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('the audit entries did not arrive');
};

describe('GET /api/admin/timeframes', () => {
  it('requires a signed-in user', async () => {
    expect((await request(app).get('/api/admin/timeframes')).status).toBe(401);
  });

  it('refuses a regular user', async () => {
    const { cookie } = await registerUser('user@example.com');

    expect((await read(cookie)).status).toBe(403);
  });

  it('is closed to an admin without two-factor', async () => {
    const weak = await registerAdminWithoutTwoFactor();

    const res = await read(weak.cookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('gives the default list while nobody has saved one, and stores nothing by being asked', async () => {
    const admin = await registerAdmin();

    const res = await read(admin.cookie);

    expect(res.status).toBe(200);
    expect(res.body.list).toEqual({
      timeframes: [...DEFAULT_TIMEFRAMES],
      updatedAt: null,
      isDefault: true,
    });
    expect(await TimeframeListModel.countDocuments()).toBe(0);
  });
});

describe('PUT /api/admin/timeframes', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app)
      .put('/api/admin/timeframes')
      .send({ timeframes: ['1D'] });

    expect(res.status).toBe(401);
  });

  it('refuses a regular user, and stores nothing', async () => {
    const { cookie } = await registerUser('user@example.com');

    const res = await save(cookie, { timeframes: ['1D'] });

    expect(res.status).toBe(403);
    expect(await TimeframeListModel.countDocuments()).toBe(0);
  });

  it('is closed to an admin without two-factor, and stores nothing', async () => {
    const weak = await registerAdminWithoutTwoFactor();

    const res = await save(weak.cookie, { timeframes: ['1D'] });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
    expect(await TimeframeListModel.countDocuments()).toBe(0);
  });

  it('saves the list longest first, and the next read gives it back', async () => {
    const admin = await registerAdmin();

    const res = await save(admin.cookie, { timeframes: ['15m', '1W', '4h', '1D'] });

    expect(res.status).toBe(200);
    expect(res.body.list).toMatchObject({
      timeframes: ['1W', '1D', '4h', '15m'],
      isDefault: false,
    });
    expect(typeof res.body.list.updatedAt).toBe('string');
    const again = await read(admin.cookie);
    expect(again.body.list.timeframes).toEqual(['1W', '1D', '4h', '15m']);
    expect(again.body.list.isDefault).toBe(false);
  });

  it('writes a day and a week in capitals, whatever the operator typed', async () => {
    const admin = await registerAdmin();

    const res = await save(admin.cookie, { timeframes: ['1d', '2w', '30m'] });

    expect(res.status).toBe(200);
    expect(res.body.list.timeframes).toEqual(['2W', '1D', '30m']);
  });

  it('keeps one document however many times it is saved, and the last save wins', async () => {
    const admin = await registerAdmin();

    await save(admin.cookie, { timeframes: ['1D', '1h'] });
    await save(admin.cookie, { timeframes: ['4h'] });

    expect(await TimeframeListModel.countDocuments()).toBe(1);
    const stored = await TimeframeListModel.findById(TIMEFRAME_LIST_ID).lean();
    expect(stored?.timeframes).toEqual(['4h']);
    expect(String(stored?.updatedBy)).toBe(admin.userId);
  });

  it('lets two first saves at once both go through and leaves one document with one of the two lists', async () => {
    const admin = await registerAdmin();

    const [first, second] = await Promise.all([
      save(admin.cookie, { timeframes: ['1D'] }),
      save(admin.cookie, { timeframes: ['4h', '1h'] }),
    ]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(await TimeframeListModel.countDocuments()).toBe(1);
    const stored = await TimeframeListModel.findById(TIMEFRAME_LIST_ID).lean();
    expect([['1D'], ['4h', '1h']]).toContainEqual(stored?.timeframes);
  });

  it('records who saved it, with the list before and after, and no more than that', async () => {
    const admin = await registerAdmin();

    await save(admin.cookie, { timeframes: ['1D', '4h'] });
    await save(admin.cookie, { timeframes: ['1h'] });

    const [first, second] = await auditEntries(admin.userId, 2);
    expect(String(first?.actorUserId)).toBe(admin.userId);
    expect(first?.targetType).toBe('timeframes');
    expect(first?.targetId).toBe(TIMEFRAME_LIST_ID);
    // Until the first save the operators were offered the default list.
    expect(first?.metadata).toEqual({
      timeframes: ['1D', '4h'],
      previous: [...DEFAULT_TIMEFRAMES],
    });
    expect(second?.metadata).toEqual({ timeframes: ['1h'], previous: ['1D', '4h'] });
  });

  describe('refuses, stores nothing and records nothing', () => {
    const REFUSED: ReadonlyArray<readonly [string, unknown]> = [
      ['an empty list', { timeframes: [] }],
      [
        'thirteen values',
        {
          timeframes: [
            '1m',
            '2m',
            '3m',
            '5m',
            '10m',
            '15m',
            '30m',
            '1h',
            '2h',
            '4h',
            '1D',
            '1W',
            '1M',
          ],
        },
      ],
      ['a value in no format of a time frame', { timeframes: ['four hours'] }],
      ['an uppercase hour', { timeframes: ['4H'] }],
      ['a zero', { timeframes: ['0h'] }],
      ['more than three digits', { timeframes: ['1000m'] }],
      ['the same value twice', { timeframes: ['1D', '1d'] }],
      ['two values of the same length', { timeframes: ['1h', '60m'] }],
      ['a value that is not a text', { timeframes: [60] }],
      ['a list that is not a list', { timeframes: '1D' }],
      ['a field it does not know', { timeframes: ['1D'], extra: true }],
      ['no body', {}],
    ];

    it.each(REFUSED)('%s', async (_name, body) => {
      const admin = await registerAdmin();

      const res = await save(admin.cookie, body);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(await TimeframeListModel.countDocuments()).toBe(0);
      expect(await AuditLogModel.countDocuments({ action: 'bot.timeframes_saved' })).toBe(0);
    });

    it('a body that is not JSON', async () => {
      const admin = await registerAdmin();

      const res = await request(app)
        .put('/api/admin/timeframes')
        .set('Cookie', admin.cookie)
        .set('Content-Type', 'text/plain')
        .send('{"timeframes":["1D"]}');

      expect(res.status).toBe(415);
      expect(await TimeframeListModel.countDocuments()).toBe(0);
    });
  });

  it('keeps what is stored when a save is refused', async () => {
    const admin = await registerAdmin();
    await save(admin.cookie, { timeframes: ['1D'] });

    const res = await save(admin.cookie, { timeframes: [] });

    expect(res.status).toBe(400);
    expect((await read(admin.cookie)).body.list.timeframes).toEqual(['1D']);
  });
});

describe('a stored list that no longer matches the schema', () => {
  it('reads as the default list, and an operator can save over it', async () => {
    const admin = await registerAdmin();
    // Written around the model, the way an old or damaged document would be.
    await TimeframeListModel.collection.insertOne({
      _id: TIMEFRAME_LIST_ID as never,
      timeframes: ['not a time frame'],
      updatedBy: admin.userId as never,
    });

    const before = await read(admin.cookie);
    expect(before.status).toBe(200);
    expect(before.body.list).toMatchObject({
      timeframes: [...DEFAULT_TIMEFRAMES],
      isDefault: true,
    });

    const saved = await save(admin.cookie, { timeframes: ['4h'] });
    expect(saved.status).toBe(200);
    expect((await read(admin.cookie)).body.list.timeframes).toEqual(['4h']);
  });
});

describe('the list and a strategy’s own time frame', () => {
  it('are not tied together: a value that is not in the list is still a valid time frame for a strategy', async () => {
    const admin = await registerAdmin();
    await save(admin.cookie, { timeframes: ['1D'] });

    const res = await request(app)
      .post('/api/admin/bots')
      .set('Cookie', admin.cookie)
      .send({ key: 'off-the-list', name: 'Off the list', symbol: 'BTCUSDT', timeframe: '2h' });

    expect(res.status).toBe(201);
    expect(res.body.bot.timeframe).toBe('2h');
  });
});
