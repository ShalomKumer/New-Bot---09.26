import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createLogger } from '../../platform/logger.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  acceptedLegalFlags,
  ACCEPTED_LEGAL,
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  giveBackupCodesTo,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { PERSONAL_DATA_MAP } from '../account/data-export/personal-data-map.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { ConsentModel } from '../legal/consent.model.js';
import { legalPendingOf } from '../legal/legal-state.js';
import { Types } from 'mongoose';
import { UserModel } from '../users/user.model.js';
import { USER_PROJECTION } from './admin-users.service.js';
import { createFakeExchange } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [createFakeExchange().adapter],
  mailer: createMemoryMailer(),
});

const PASSWORD = 'correct horse battery staple';

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const registerUser = async (email: string) => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Someone', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieHeader(res), userId };
};

/** An admin the way the product leaves one: promoted in the database, two-factor on. */
const registerAdmin = async (email = 'admin@example.com') => {
  const { cookie, userId } = await registerUser(email);
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(userId, env);
  return { cookie, userId };
};

let seeded = 0;
/** A person written straight to the database (a Google account: no password, nothing sent). */
const seedUser = async (email: string, extra: Record<string, unknown> = {}) => {
  seeded += 1;
  return UserModel.create({
    email,
    displayName: `Person ${String(seeded)}`,
    googleId: `google-${String(seeded)}`,
    emailVerified: true,
    ...acceptedLegalFlags(),
    ...extra,
  });
};

const list = (cookie: string, query = '') =>
  request(app).get(`/api/admin/users${query}`).set('Cookie', cookie);
const detail = (cookie: string, id: string) =>
  request(app).get(`/api/admin/users/${id}`).set('Cookie', cookie);

const SUMMARY_KEYS = [
  'botCount',
  'createdAt',
  'displayName',
  'email',
  'emailVerified',
  'id',
  'lastLoginAt',
  'legalCurrent',
  'privacyVersion',
  'role',
  'signIn',
  'status',
  'termsVersion',
  'twoFactorEnabled',
];

describe('who may use /api/admin/users', () => {
  it('refuses a request with no session', async () => {
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
    expect((await request(app).get('/api/admin/users/507f1f77bcf86cd799439011')).status).toBe(401);
  });

  it('refuses a signed-in user who is not an admin', async () => {
    const { cookie } = await registerUser('plain@example.com');
    expect((await list(cookie)).status).toBe(403);
    expect((await detail(cookie, '507f1f77bcf86cd799439011')).status).toBe(403);
  });

  it('refuses an admin who has not turned two-factor on', async () => {
    const { cookie, userId } = await registerUser('nofactor@example.com');
    await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
    const res = await list(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await detail(cookie, userId)).status).toBe(403);
  });

  it('is closed to an admin who has not accepted the documents in force', async () => {
    const { cookie, userId } = await registerAdmin();
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1 } });
    const res = await list(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('keeps no answer in any cache', async () => {
    const { cookie, userId } = await registerAdmin();
    expect((await list(cookie)).headers['cache-control']).toBe('no-store');
    expect((await detail(cookie, userId)).headers['cache-control']).toBe('no-store');
  });
});

describe('GET /api/admin/users', () => {
  it('lists the newest account first, with what support needs and nothing more', async () => {
    const { cookie, userId: adminId } = await registerAdmin();
    const google = await seedUser('google.person@example.com', { lastLoginAt: new Date() });
    const unaccepted = await seedUser('old.terms@example.com', { termsVersion: '2020-01-01' });

    const res = await list(cookie);
    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    const ids = (res.body.users as { id: string }[]).map((u) => u.id);
    expect(ids).toEqual([unaccepted.id, google.id, adminId]);

    const [first, second, third] = res.body.users;
    expect(Object.keys(first).sort()).toEqual(SUMMARY_KEYS);
    expect(first).toMatchObject({
      email: 'old.terms@example.com',
      status: 'active',
      role: 'user',
      emailVerified: true,
      twoFactorEnabled: false,
      signIn: { password: false, google: true },
      termsVersion: '2020-01-01',
      legalCurrent: false,
      botCount: 0,
      lastLoginAt: null,
    });
    expect(second).toMatchObject({ legalCurrent: true, signIn: { password: false, google: true } });
    expect(typeof second.lastLoginAt).toBe('string');
    expect(third).toMatchObject({
      role: 'admin',
      twoFactorEnabled: true,
      signIn: { password: true, google: false },
    });
  });

  it('counts the bots of each person with one answer for the page', async () => {
    const { cookie } = await registerAdmin();
    const withBots = await seedUser('bots@example.com');
    const without = await seedUser('nobots@example.com');
    const strategy = (
      await request(app)
        .post('/api/admin/bots')
        .set('Cookie', cookie)
        .send({ key: 'btc-1d-s1', name: 'BTC', symbol: 'BTCUSDT', timeframe: '1D' })
    ).body.bot as { id: string };
    await ConnectionModel.create({
      userId: withBots._id,
      botId: strategy.id,
      account: connectionAccountFixture(),
    });

    const users = (await list(cookie)).body.users as { id: string; botCount: number }[];
    expect(users.find((u) => u.id === withBots.id)?.botCount).toBe(1);
    expect(users.find((u) => u.id === without.id)?.botCount).toBe(0);
  });

  it('answers an empty list when nobody matches', async () => {
    const { cookie } = await registerAdmin();
    const res = await list(cookie, '?q=nobody-has-this');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ users: [], nextCursor: null });
  });

  describe('search', () => {
    it('matches the start of an address, whatever the case', async () => {
      const { cookie } = await registerAdmin();
      await seedUser('alice@example.com');
      await seedUser('alicia@example.com');
      await seedUser('bob@example.com');

      const found = (await list(cookie, '?q=ALI')).body.users as { email: string }[];
      expect(found.map((u) => u.email).sort()).toEqual(['alice@example.com', 'alicia@example.com']);
      // The start, not the middle: "example" is in every address and in none of their beginnings.
      expect((await list(cookie, '?q=example')).body.users).toEqual([]);
      expect((await list(cookie, '?q=%20alice%40ex%20')).body.users).toHaveLength(1);
    });

    it('takes what is typed literally: a pattern matches nothing it should not', async () => {
      const { cookie } = await registerAdmin();
      await seedUser('abc@example.com');
      await seedUser('a.c@example.com');

      expect(
        (await list(cookie, '?q=a.c')).body.users.map((u: { email: string }) => u.email),
      ).toEqual(['a.c@example.com']);
      expect((await list(cookie, `?q=${encodeURIComponent('.*')}`)).body.users).toEqual([]);
      expect((await list(cookie, `?q=${encodeURIComponent('(a|b')}`)).status).toBe(200);
      expect((await list(cookie, `?q=${encodeURIComponent('^abc')}`)).body.users).toEqual([]);
    });

    it('finds an account by its whole id', async () => {
      const { cookie } = await registerAdmin();
      const target = await seedUser('target@example.com');
      await seedUser('other@example.com');

      const res = await list(cookie, `?q=${target.id}`);
      expect((res.body.users as { id: string }[]).map((u) => u.id)).toEqual([target.id]);
    });

    it('can be narrowed by status', async () => {
      const { cookie } = await registerAdmin();
      await seedUser('active@example.com');
      const closing = await seedUser('closing@example.com', { status: 'closing' });
      const suspended = await seedUser('suspended@example.com', { status: 'suspended' });

      const closingOnly = (await list(cookie, '?status=closing')).body.users as { id: string }[];
      expect(closingOnly.map((u) => u.id)).toEqual([closing.id]);
      const both = await list(cookie, '?status=suspended&q=susp');
      expect((both.body.users as { id: string }[]).map((u) => u.id)).toEqual([suspended.id]);
      expect((await list(cookie, '?status=suspended&q=active')).body.users).toEqual([]);
    });
  });

  describe('pages', () => {
    it('gives 50 at a time, newest first, and a cursor to the rest with nobody twice', async () => {
      const { cookie } = await registerAdmin();
      await UserModel.insertMany(
        Array.from({ length: 55 }, (_, i) => ({
          email: `bulk${String(i).padStart(2, '0')}@example.com`,
          displayName: 'Bulk',
          googleId: `bulk-google-${String(i)}`,
          emailVerified: true,
        })),
        { ordered: true },
      );

      const first = await list(cookie);
      expect(first.body.users).toHaveLength(50);
      expect(first.body.nextCursor).toBe(first.body.users[49].id);
      const second = await list(cookie, `?cursor=${first.body.nextCursor as string}`);
      expect(second.body.users).toHaveLength(6); // 5 more bulk + the admin
      expect(second.body.nextCursor).toBeNull();

      const all = [...first.body.users, ...second.body.users].map((u: { id: string }) => u.id);
      expect(new Set(all).size).toBe(56);
      expect(first.body.users[0].email).toBe('bulk54@example.com');
      expect(second.body.users.at(-1).email).toBe('admin@example.com');
    });

    it('has no next page when the people fit exactly one', async () => {
      const { cookie } = await registerAdmin();
      await UserModel.insertMany(
        Array.from({ length: 49 }, (_, i) => ({
          email: `exact${String(i)}@example.com`,
          displayName: 'Exact',
          googleId: `exact-google-${String(i)}`,
        })),
      );
      const res = await list(cookie);
      expect(res.body.users).toHaveLength(50);
      expect(res.body.nextCursor).toBeNull();
    });
  });

  describe('a query it does not understand', () => {
    it.each([
      ['an unknown parameter', '?sort=email'],
      ['a parameter given twice', '?q=a&q=b'],
      ['an operator object', '?q[$ne]=x'],
      ['an operator in the status', '?status[$ne]=active'],
      ['an empty search', '?q='],
      ['a search of only spaces', '?q=%20%20'],
      ['a search that is too long', `?q=${'a'.repeat(255)}`],
      ['a NUL byte, which the database refuses in a pattern', '?q=a%00b'],
      ['a control character', '?q=a%0Ab'],
      ['a status that does not exist', '?status=banned'],
      ['a legal filter that does not exist', '?legal=maybe'],
      ['a legal filter given twice', '?legal=pending&legal=current'],
      ['an operator in the legal filter', '?legal[$ne]=pending'],
      ['a cursor that is not an id', '?cursor=abc'],
      ['a cursor in capitals', '?cursor=507F1F77BCF86CD799439011'],
    ])('answers 400 for %s', async (_label, query) => {
      const { cookie } = await registerAdmin();
      const res = await list(cookie, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('the filter by the documents', () => {
    // Every way an account can stand: both in force, one old, one missing, nothing, a version from the future.
    const STANDINGS: [string, Record<string, unknown>][] = [
      ['both current', {}],
      ['terms old', { termsVersion: '2020-01-01' }],
      ['privacy old', { privacyVersion: '2020-01-01' }],
      ['both old', { termsVersion: '2020-01-01', privacyVersion: '2020-01-01' }],
      ['terms missing', { termsVersion: undefined }],
      ['privacy missing', { privacyVersion: undefined }],
      ['nothing accepted', { termsVersion: undefined, privacyVersion: undefined }],
      ['terms from the future', { termsVersion: '2999-01-01' }],
    ];
    // An account that is being deleted is neither open nor closed (the consents report does not count it).
    const BEING_DELETED = { status: 'closing', termsVersion: '2020-01-01' };

    const seedStandings = async () => {
      const seededPeople = [];
      for (const [index, [label, extra]] of STANDINGS.entries()) {
        const person = await seedUser(`standing${String(index)}@example.com`, extra);
        seededPeople.push({ id: person.id as string, label, person });
      }
      return seededPeople;
    };

    it('shows exactly the accounts the gate closes for legal=pending - and the others for legal=current', async () => {
      const { cookie, userId } = await registerAdmin();
      const people = await seedStandings();
      const deleting = await seedUser('deleting@example.com', BEING_DELETED);
      const closed = people
        .filter(({ person }) => legalPendingOf(person).length > 0)
        .map(({ id }) => id)
        .sort();
      const open = people
        .filter(({ person }) => legalPendingOf(person).length === 0)
        .map(({ id }) => id)
        .sort();
      // Sanity: the table holds both kinds, so neither side of the assertion is empty.
      expect(closed.length).toBeGreaterThan(0);
      expect(open.length).toBeGreaterThan(0);

      const pending = await list(cookie, '?legal=pending');
      expect(pending.status).toBe(200);
      expect(pending.body.users.map((u: { id: string }) => u.id).sort()).toEqual(closed);
      expect(pending.body.users.map((u: { id: string }) => u.id)).not.toContain(deleting.id);
      for (const user of pending.body.users as { legalCurrent: boolean }[])
        expect(user.legalCurrent).toBe(false);

      const current = await list(cookie, '?legal=current');
      // The admin registered through the product is open, too.
      expect(current.body.users.map((u: { id: string }) => u.id).sort()).toEqual(
        [...open, userId].sort(),
      );
      for (const user of current.body.users as { legalCurrent: boolean }[])
        expect(user.legalCurrent).toBe(true);
    });

    it('leaves out an account that is being deleted, for either answer - but not without the filter', async () => {
      const { cookie } = await registerAdmin();
      const deleting = await seedUser('deleting@example.com', BEING_DELETED);
      const gone = await seedUser('gone@example.com', { status: 'closing' });

      for (const legal of ['pending', 'current']) {
        const ids = (await list(cookie, `?legal=${legal}`)).body.users.map(
          (u: { id: string }) => u.id,
        );
        expect(ids).not.toContain(deleting.id);
        expect(ids).not.toContain(gone.id);
      }
      const all = (await list(cookie)).body.users.map((u: { id: string }) => u.id);
      expect(all).toContain(deleting.id);
      expect(all).toContain(gone.id);
    });

    it('combines with the status, the search and the cursor', async () => {
      const { cookie } = await registerAdmin();
      await seedUser('late1@example.com', { termsVersion: '2020-01-01' });
      await seedUser('late2@example.com', { termsVersion: '2020-01-01', status: 'suspended' });
      await seedUser('prompt@example.com');

      const suspended = await list(cookie, '?legal=pending&status=suspended');
      expect(suspended.body.users.map((u: { email: string }) => u.email)).toEqual([
        'late2@example.com',
      ]);
      const searched = await list(cookie, '?legal=pending&q=late1');
      expect(searched.body.users.map((u: { email: string }) => u.email)).toEqual([
        'late1@example.com',
      ]);
      const none = await list(cookie, '?legal=pending&q=prompt');
      expect(none.body).toEqual({ users: [], nextCursor: null });

      await UserModel.insertMany(
        Array.from({ length: 51 }, (_, i) => ({
          email: `old${String(i)}@example.com`,
          displayName: 'Old',
          googleId: `old-google-${String(i)}`,
        })),
      );
      const first = await list(cookie, '?legal=pending');
      expect(first.body.users).toHaveLength(50);
      expect(first.body.nextCursor).not.toBeNull();
      const second = await list(cookie, `?legal=pending&cursor=${first.body.nextCursor as string}`);
      expect(second.body.nextCursor).toBeNull();
      expect(first.body.users.length + second.body.users.length).toBe(53);
    });

    it('records that the filter was used, and nothing else about it', async () => {
      const { cookie, userId } = await registerAdmin();
      await list(cookie, '?legal=pending');
      const entry = await waitForAuditEntry({ action: 'admin.users_list', actorUserId: userId });
      expect(entry.metadata).toEqual({
        searched: false,
        status: null,
        legal: 'pending',
        returned: 0,
      });
    });
  });

  it('records that the list was seen, and never what was searched for', async () => {
    const { cookie, userId } = await registerAdmin();
    await seedUser('private.person@example.com');

    await list(cookie, '?q=private.person&status=active');
    const entry = await waitForAuditEntry({ action: 'admin.users_list', actorUserId: userId });
    expect(entry.outcome).toBe('success');
    expect(entry.metadata).toEqual({
      searched: true,
      status: 'active',
      legal: null,
      returned: 1,
    });
    expect(JSON.stringify(entry.toObject())).not.toContain('private.person');
  });
});

describe('GET /api/admin/users/:id', () => {
  const seedStrategy = async (adminCookie: string, key = 'btc-1d-s1', name = 'BTC 1D · One') =>
    (
      await request(app)
        .post('/api/admin/bots')
        .set('Cookie', adminCookie)
        .send({ key, name, symbol: 'BTCUSDT', timeframe: '1D' })
    ).body.bot as { id: string };

  it('shows one person: the account, the consents, the bots and the latest events', async () => {
    const { cookie, userId: adminId } = await registerAdmin();
    const person = await seedUser('person@example.com', { lastLoginAt: new Date() });
    await ConsentModel.create([
      { userId: person._id, document: 'terms', version: '2026-10-10', via: 'register' },
      { userId: person._id, document: 'privacy', version: '2026-10-10', via: 'register' },
    ]);
    const strategy = await seedStrategy(cookie);
    await ConnectionModel.create({
      userId: person._id,
      botId: strategy.id,
      account: connectionAccountFixture({ label: 'My BTC sub', isUsable: false }),
      status: 'paused',
      pauseReason: 'strategy_deactivated',
    });
    await AuditLogModel.create({
      actorUserId: person._id,
      action: 'auth.login',
      outcome: 'failure',
      ip: '203.0.113.9',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      metadata: { reason: 'wrong_password' },
    });

    const res = await detail(cookie, person.id);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      id: person.id,
      email: 'person@example.com',
      botCount: 1,
      legalCurrent: true,
    });
    // Newest first; written in the same instant, the one written last comes first.
    expect(res.body.consents).toEqual([
      expect.objectContaining({ document: 'privacy', version: '2026-10-10', via: 'register' }),
      expect.objectContaining({ document: 'terms', version: '2026-10-10', via: 'register' }),
    ]);
    expect(res.body.bots).toEqual([
      expect.objectContaining({
        strategyName: 'BTC 1D · One',
        exchange: 'binance',
        accountLabel: 'My BTC sub',
        status: 'paused',
        pauseReason: 'strategy_deactivated',
        accountUsable: false,
        lastTradeAt: null,
      }),
    ]);
    expect(res.body.events).toEqual([
      expect.objectContaining({
        action: 'auth.login',
        outcome: 'failure',
        ip: '203.0.113.9',
        browser: 'Chrome',
        os: 'Windows',
        reason: 'wrong_password',
      }),
    ]);
    // Looking at an account is not an event of that account.
    expect(adminId).not.toBe(person.id);
  });

  it('shows an account with nothing yet: empty lists, not errors', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('fresh@example.com', { termsVersion: undefined });
    const res = await detail(cookie, person.id);
    expect(res.status).toBe(200);
    expect(res.body.consents).toEqual([]);
    expect(res.body.bots).toEqual([]);
    expect(res.body.events).toEqual([]);
    expect(res.body.user.botCount).toBe(0);
    expect(res.body.truncated).toEqual({ consents: false, bots: false, events: false });
  });

  it('shows the 50 newest events and no more', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('busy@example.com');
    const start = Date.now() - 60 * 60 * 1000;
    await AuditLogModel.insertMany(
      Array.from({ length: 60 }, (_, i) => ({
        actorUserId: person._id,
        action: `event.n${String(i)}`,
        outcome: 'success',
        createdAt: new Date(start + i * 1000),
      })),
    );

    const res = await detail(cookie, person.id);
    const events = res.body.events as { action: string }[];
    expect(events).toHaveLength(50);
    expect(events[0]?.action).toBe('event.n59');
    expect(events.at(-1)?.action).toBe('event.n10');
    expect(res.body.truncated.events).toBe(true);
  });

  it('says a section is cut only when it is: exactly 50 events are all of them', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('exactly@example.com');
    const start = Date.now() - 60 * 60 * 1000;
    await AuditLogModel.insertMany(
      Array.from({ length: 50 }, (_, i) => ({
        actorUserId: person._id,
        action: `event.n${String(i)}`,
        createdAt: new Date(start + i * 1000),
      })),
    );

    const res = await detail(cookie, person.id);
    expect(res.body.events).toHaveLength(50);
    expect(res.body.truncated).toEqual({ consents: false, bots: false, events: false });
  });

  it('counts every bot, and says the list is cut, when a person has more than are shown', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('manybots@example.com');
    await ConnectionModel.insertMany(
      Array.from({ length: 101 }, () => ({
        userId: person._id,
        botId: new Types.ObjectId(),
        account: connectionAccountFixture(),
      })),
    );

    const res = await detail(cookie, person.id);
    expect(res.body.bots).toHaveLength(100);
    expect(res.body.user.botCount).toBe(101);
    expect(res.body.truncated.bots).toBe(true);
  });

  it('says the consents are cut when there are more than are shown', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('manyconsents@example.com');
    await ConsentModel.insertMany(
      Array.from({ length: 101 }, (_, i) => ({
        userId: person._id,
        document: 'terms',
        version: new Date(Date.UTC(2000, 0, 1 + i)).toISOString().slice(0, 10),
        via: 'accept',
      })),
    );

    const res = await detail(cookie, person.id);
    expect(res.body.consents).toHaveLength(100);
    expect(res.body.truncated.consents).toBe(true);
  });

  it('shows a reason only when it is a short one of the kind the product writes', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('reasons@example.com');
    const now = Date.now();
    await AuditLogModel.insertMany([
      {
        actorUserId: person._id,
        action: 'a.ok',
        createdAt: new Date(now - 1000),
        metadata: { reason: 'wrong_password', email: 'someone.else@example.com' },
      },
      {
        actorUserId: person._id,
        action: 'a.spaces',
        createdAt: new Date(now - 2000),
        metadata: { reason: 'has spaces and @ symbols' },
      },
      {
        actorUserId: person._id,
        action: 'a.long',
        createdAt: new Date(now - 3000),
        metadata: { reason: 'x'.repeat(61) },
      },
      {
        actorUserId: person._id,
        action: 'a.object',
        createdAt: new Date(now - 4000),
        metadata: { reason: { nested: 1 } },
      },
      { actorUserId: person._id, action: 'a.none', createdAt: new Date(now - 5000) },
    ]);

    const res = await detail(cookie, person.id);
    const reasons = (res.body.events as { action: string; reason: string | null }[]).map(
      (e) => e.reason,
    );
    expect(reasons).toEqual(['wrong_password', null, null, null, null]);
    // The rest of what the entry holds - another person's address - is not part of the answer.
    expect(JSON.stringify(res.body)).not.toContain('someone.else');
  });

  it('answers 404 for an id nobody has, one that is malformed, and one in capitals that is not theirs', async () => {
    const { cookie } = await registerAdmin();
    for (const id of ['507f1f77bcf86cd799439011', 'not-an-id', '123', '507f1f77bcf86cd79943901']) {
      const res = await detail(cookie, id);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    // An object in the path never reaches the database as anything but text.
    expect((await detail(cookie, '%7B%22%24ne%22%3A1%7D')).status).toBe(404);
  });

  it('finds an id written in capitals', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('caps@example.com');
    expect((await detail(cookie, person.id.toUpperCase())).status).toBe(200);
  });

  it('records every view with the person looked at, and a view that found nobody', async () => {
    const { cookie, userId: adminId } = await registerAdmin();
    const person = await seedUser('watched@example.com');

    await detail(cookie, person.id);
    const seen = await waitForAuditEntry({
      action: 'admin.user_view',
      outcome: 'success',
      actorUserId: adminId,
    });
    expect(seen.targetType).toBe('user');
    expect(seen.targetId).toBe(person.id);

    await detail(cookie, '507f1f77bcf86cd799439011');
    const missed = await waitForAuditEntry({
      action: 'admin.user_view',
      outcome: 'failure',
      actorUserId: adminId,
      targetId: '507f1f77bcf86cd799439011',
    });
    expect(missed.metadata).toEqual({ reason: 'not_found' });

    // What was typed in the URL, when it is not an id, is not written down.
    await detail(cookie, 'some-typed-text');
    await waitForAuditEntry({
      action: 'admin.user_view',
      outcome: 'failure',
      actorUserId: adminId,
      targetId: { $exists: false },
    });
    expect(await AuditLogModel.countDocuments({ targetId: 'some-typed-text' })).toBe(0);
  });
});

describe('what never reaches the operator', () => {
  /** Every key of every object in a JSON answer, at any depth. */
  const keysOf = (value: unknown, found = new Set<string>()): Set<string> => {
    if (Array.isArray(value)) value.forEach((item) => keysOf(item, found));
    else if (typeof value === 'object' && value !== null) {
      for (const [key, inner] of Object.entries(value)) {
        found.add(key);
        keysOf(inner, found);
      }
    }
    return found;
  };

  it('is not in either answer: no hash, no sealed secret, no backup code, no key, no sub-account id', async () => {
    const { cookie } = await registerAdmin();
    const strategy = (
      await request(app)
        .post('/api/admin/bots')
        .set('Cookie', cookie)
        .send({ key: 'secret-test-1', name: 'Secret test', symbol: 'BTCUSDT', timeframe: '1D' })
    ).body.bot as { id: string };

    // A person with every kind of secret the database can hold for one.
    const victim = await seedUser('victim@example.com', {
      passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$DISTINCTIVE-HASH-VALUE',
      twoFactorPendingSecret: {
        v: 1,
        iv: 'UEVORElORw==',
        ciphertext: 'UEVORElORy1DSVBIRVI=',
        tag: 'UEVORElORy1UQUc=',
      },
      failedLoginCount: 3,
      lockedUntil: new Date(Date.now() + 60_000),
    });
    await enableTwoFactorFor(victim.id, env);
    await giveBackupCodesTo(victim.id, env);
    await ConnectionModel.create({
      userId: victim._id,
      botId: strategy.id,
      account: connectionAccountFixture({
        label: 'Visible label',
        subAccountRef: 'SUBREF-SHOULD-NOT-LEAK',
        exchangeUid: 'UID-SHOULD-NOT-LEAK',
        apiKeyEncrypted: {
          v: 1,
          iv: 'aXY=',
          ciphertext: 'APIKEY-CIPHERTEXT-SHOULD-NOT-LEAK',
          tag: 'dGFn',
        },
        apiSecretEncrypted: {
          v: 1,
          iv: 'aXY=',
          ciphertext: 'APISECRET-CIPHERTEXT-SHOULD-NOT-LEAK',
          tag: 'dGFn',
        },
      }),
      signalLockUntil: new Date(Date.now() + 60_000),
    });
    await AuditLogModel.create({
      actorUserId: victim._id,
      action: 'auth.login',
      userAgent: 'RAW-USER-AGENT-TEXT-SHOULD-NOT-LEAK Chrome/126.0 Windows NT 10.0',
      metadata: { reason: 'wrong_password', note: 'METADATA-SHOULD-NOT-LEAK' },
    });

    // Plain objects: a Mongoose subdocument's own values are its internals, not the sealed text.
    const stored = (
      await UserModel.findById(victim.id).select(
        '+passwordHash +twoFactorSecret +twoFactorPendingSecret +twoFactorBackupCodes',
      )
    )?.toObject();
    const sealed = (value: unknown): string[] =>
      Object.values((value ?? {}) as Record<string, unknown>).filter(
        (part): part is string => typeof part === 'string',
      );
    expect(sealed(stored?.twoFactorSecret).length).toBeGreaterThanOrEqual(3);
    expect(sealed(stored?.twoFactorPendingSecret).length).toBeGreaterThanOrEqual(3);
    const secrets = [
      stored?.passwordHash,
      ...sealed(stored?.twoFactorSecret),
      ...sealed(stored?.twoFactorPendingSecret),
      ...(stored?.twoFactorBackupCodes ?? []),
      'SUBREF-SHOULD-NOT-LEAK',
      'UID-SHOULD-NOT-LEAK',
      'APIKEY-CIPHERTEXT-SHOULD-NOT-LEAK',
      'APISECRET-CIPHERTEXT-SHOULD-NOT-LEAK',
      'RAW-USER-AGENT-TEXT-SHOULD-NOT-LEAK',
      'METADATA-SHOULD-NOT-LEAK',
    ].filter((v): v is string => typeof v === 'string' && v.length >= 4);
    expect(secrets.length).toBeGreaterThan(10);

    const answers = [await detail(cookie, victim.id), await list(cookie, '?q=victim')];
    for (const res of answers) {
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      for (const secret of secrets) expect(text).not.toContain(secret);
      for (const forbidden of [
        'passwordHash',
        'twoFactorSecret',
        'twoFactorPendingSecret',
        'twoFactorPendingUntil',
        'twoFactorLastStep',
        'twoFactorFailedCount',
        'twoFactorLockedUntil',
        'googleId',
        'twoFactorBackupCodes',
        'apiKeyEncrypted',
        'apiSecretEncrypted',
        'subAccountRef',
        'exchangeUid',
        'signalLockUntil',
        'sessionVersion',
        'failedLoginCount',
        'lockedUntil',
        'userAgent',
        'metadata',
      ]) {
        expect(keysOf(res.body).has(forbidden)).toBe(false);
      }
    }
  });

  it('has exactly the keys it is meant to, in every part of the page of one person', async () => {
    const { cookie } = await registerAdmin();
    const strategy = (
      await request(app)
        .post('/api/admin/bots')
        .set('Cookie', cookie)
        .send({ key: 'shape-test-1', name: 'Shape test', symbol: 'BTCUSDT', timeframe: '1D' })
    ).body.bot as { id: string };
    const person = await seedUser('shape@example.com');
    await ConsentModel.create({
      userId: person._id,
      document: 'risk',
      version: '2026-10-10',
      via: 'bot_start',
      exchange: 'binance',
      ip: '198.51.100.7',
      userAgent: 'x',
    });
    await ConnectionModel.create({
      userId: person._id,
      botId: strategy.id,
      account: connectionAccountFixture(),
    });
    await AuditLogModel.create({
      actorUserId: person._id,
      action: 'auth.login',
      ip: '203.0.113.1',
      userAgent: 'curl/8',
      metadata: {},
    });

    const body = (await detail(cookie, person.id)).body;
    expect(Object.keys(body).sort()).toEqual(['bots', 'consents', 'events', 'truncated', 'user']);
    expect(Object.keys(body.user).sort()).toEqual(SUMMARY_KEYS);
    expect(Object.keys(body.consents[0]).sort()).toEqual([
      'at',
      'document',
      'exchange',
      'version',
      'via',
    ]);
    expect(Object.keys(body.bots[0]).sort()).toEqual([
      'accountLabel',
      'accountUsable',
      'createdAt',
      'exchange',
      'id',
      'lastTradeAt',
      'pauseReason',
      'status',
      'strategyName',
    ]);
    expect(Object.keys(body.events[0]).sort()).toEqual([
      'action',
      'at',
      'browser',
      'ip',
      'os',
      'outcome',
      'reason',
    ]);
  });

  it('draws every account field only from ones the personal-data map allows to be given back', () => {
    const rule = PERSONAL_DATA_MAP['User'];
    expect(rule?.kind).toBe('person');
    if (rule?.kind !== 'person') return;
    const computed = new Set(['hasPassword', 'hasGoogle']);
    for (const field of Object.keys(USER_PROJECTION)) {
      if (computed.has(field)) continue;
      expect(rule.fields[field], `${field} is not in the map`).toEqual({ export: true });
    }
    // The two computed answers read a credential, but hand out only whether it is there.
    expect(JSON.stringify(USER_PROJECTION.hasPassword)).toContain('$type');
    expect(JSON.stringify(USER_PROJECTION.hasGoogle)).toContain('$type');
  });
});

describe('a look is recorded, or it does not happen', () => {
  const HUGE_AGENT = 'A'.repeat(1000);

  it('records a look made with a very long User-Agent, cut to what the log stores', async () => {
    const { cookie, userId } = await registerAdmin();
    const person = await seedUser('long.agent@example.com');

    expect((await detail(cookie, person.id).set('User-Agent', HUGE_AGENT)).status).toBe(200);
    const viewed = await waitForAuditEntry({ action: 'admin.user_view', actorUserId: userId });
    expect(viewed.userAgent).toHaveLength(400);

    expect((await list(cookie).set('User-Agent', HUGE_AGENT)).status).toBe(200);
    const listed = await waitForAuditEntry({ action: 'admin.users_list', actorUserId: userId });
    expect(listed.userAgent).toHaveLength(400);
  });

  it('answers nothing - not the list, not a person - when the look cannot be written down', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('unrecorded@example.com');
    const original = AuditLogModel.create.bind(AuditLogModel);
    const refuseAdminLooks = vi
      .spyOn(AuditLogModel, 'create')
      .mockImplementation(((doc: { action?: string }) =>
        doc.action?.startsWith('admin.') === true
          ? Promise.reject(new Error('the log is down'))
          : original(doc as never)) as never);

    try {
      for (const path of ['/api/admin/users', `/api/admin/users/${person.id}`]) {
        const res = await request(app).get(path).set('Cookie', cookie);
        expect(res.status).toBe(500);
        expect(res.body).toEqual({
          error: { code: 'INTERNAL_ERROR', message: expect.any(String) },
        });
        expect(JSON.stringify(res.body)).not.toContain('unrecorded@example.com');
      }
      // A miss is a look too: it is not answered "not found" when it could not be recorded.
      expect((await detail(cookie, '507f1f77bcf86cd799439011')).status).toBe(500);
    } finally {
      refuseAdminLooks.mockRestore();
    }
  });
});

describe('what was typed is not written to the request log either', () => {
  it('keeps the search, the cursor and a typed id out of every line', async () => {
    const lines: string[] = [];
    const logEnv = createTestEnv({ LOG_LEVEL: 'info' });
    const loggingApp = createApp({
      env: logEnv,
      logger: createLogger(logEnv, { write: (line: string) => void lines.push(line) }),
      isDatabaseConnected: () => true,
      exchangeAdapters: [createFakeExchange().adapter],
      mailer: createMemoryMailer(),
    });
    const { cookie } = await registerAdmin();
    const person = await seedUser('quiet.person@example.com');
    const get = (path: string) => request(loggingApp).get(path).set('Cookie', cookie);

    expect((await get('/api/admin/users?q=quiet.person%40example.com&status=active')).status).toBe(
      200,
    );
    expect((await get(`/api/admin/users?cursor=${'a'.repeat(24)}`)).status).toBe(200);
    expect((await get('/api/admin/users/typed-by-hand%40example.com')).status).toBe(404);
    expect((await get(`/api/admin/users/${person.id}`)).status).toBe(200);
    expect((await get('/api/admin/users?q=a%00b')).status).toBe(400);

    const log = lines.join('');
    expect(log).toContain('/api/admin/users'); // the access log still says what was asked for
    expect(log).toContain('"method":"GET"');
    expect(log).not.toContain('quiet.person');
    expect(log).not.toContain('typed-by-hand');
    expect(log).not.toContain('"query"');
    expect(log).not.toContain('"params"');
    expect(log).not.toContain(person.id);
  });
});

describe('more shapes of the same list', () => {
  it('walks a status and a search together through the pages, with nobody twice', async () => {
    const { cookie } = await registerAdmin();
    await UserModel.insertMany(
      Array.from({ length: 120 }, (_, i) => ({
        email: `${i % 2 === 0 ? 'closing' : 'other'}${String(i).padStart(3, '0')}@example.com`,
        displayName: 'Mixed',
        googleId: `mixed-google-${String(i)}`,
        status: i % 2 === 0 ? 'closing' : 'active',
      })),
    );

    const first = await list(cookie, '?q=closing&status=closing');
    expect(first.body.users).toHaveLength(50);
    expect(first.body.nextCursor).not.toBeNull();
    const second = await list(
      cookie,
      `?q=closing&status=closing&cursor=${first.body.nextCursor as string}`,
    );
    expect(second.body.users).toHaveLength(10);
    expect(second.body.nextCursor).toBeNull();

    const ids = [...first.body.users, ...second.body.users].map((u: { id: string }) => u.id);
    expect(new Set(ids).size).toBe(60);
    for (const user of [...first.body.users, ...second.body.users]) {
      expect(user.email.startsWith('closing')).toBe(true);
      expect(user.status).toBe('closing');
    }
  });

  it('shows a bot whose strategy is gone, with no name', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('orphan@example.com');
    await ConnectionModel.create({
      userId: person._id,
      botId: new Types.ObjectId(),
      account: connectionAccountFixture(),
    });

    const res = await detail(cookie, person.id);
    expect(res.status).toBe(200);
    expect(res.body.bots).toHaveLength(1);
    expect(res.body.bots[0].strategyName).toBeNull();
  });

  it('hands on a name or a label that holds markup as the text it is', async () => {
    const { cookie } = await registerAdmin();
    const strategy = (
      await request(app)
        .post('/api/admin/bots')
        .set('Cookie', cookie)
        .send({ key: 'markup-test-1', name: 'Markup test', symbol: 'BTCUSDT', timeframe: '1D' })
    ).body.bot as { id: string };
    const person = await seedUser('markup@example.com', {
      displayName: '<img src=x onerror=alert(1)>',
    });
    await ConnectionModel.create({
      userId: person._id,
      botId: strategy.id,
      account: connectionAccountFixture({ label: '<script>alert(2)</script>' }),
    });

    const res = await detail(cookie, person.id);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body.user.displayName).toBe('<img src=x onerror=alert(1)>');
    expect(res.body.bots[0].accountLabel).toBe('<script>alert(2)</script>');
  });
});
