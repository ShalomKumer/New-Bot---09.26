import request from 'supertest';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { createApp } from '../../app.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  acceptedLegalFlags,
  ACCEPTED_LEGAL,
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { PERSONAL_DATA_MAP } from '../account/data-export/personal-data-map.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { ConsentModel } from '../legal/consent.model.js';
import { legalCurrentFilter, legalPendingFilter, legalPendingOf } from '../legal/legal-state.js';
import { UserModel } from '../users/user.model.js';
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
const OLD = '2020-01-01';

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
const seedUser = async (extra: Record<string, unknown> = {}) => {
  seeded += 1;
  return UserModel.create({
    email: `person${String(seeded)}@example.com`,
    displayName: `Person ${String(seeded)}`,
    googleId: `google-${String(seeded)}`,
    emailVerified: true,
    ...acceptedLegalFlags(),
    ...extra,
  });
};

/** The rows of the consents an account that accepted a version has - the proof the flags rest on. */
const proveAcceptance = (userId: Types.ObjectId, terms: string, privacy: string) =>
  ConsentModel.create([
    { userId, document: 'terms', version: terms, via: 'accept' },
    { userId, document: 'privacy', version: privacy, via: 'accept' },
  ]);

const report = (cookie: string, query = '') =>
  request(app).get(`/api/admin/consents${query}`).set('Cookie', cookie);

describe('who may use /api/admin/consents', () => {
  it('refuses a request with no session', async () => {
    expect((await request(app).get('/api/admin/consents')).status).toBe(401);
  });

  it('refuses a signed-in user who is not an admin', async () => {
    const { cookie } = await registerUser('plain@example.com');
    expect((await report(cookie)).status).toBe(403);
  });

  it('refuses an admin who has not turned two-factor on', async () => {
    const { cookie, userId } = await registerUser('nofactor@example.com');
    await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
    const res = await report(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('is closed to an admin who has not accepted the documents in force', async () => {
    const { cookie, userId } = await registerAdmin();
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1 } });
    const res = await report(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('keeps no answer in any cache', async () => {
    const { cookie } = await registerAdmin();
    expect((await report(cookie)).headers['cache-control']).toBe('no-store');
  });

  it('writes nothing down for a request that was refused', async () => {
    const { cookie } = await registerUser('refused@example.com');
    await report(cookie);
    await request(app).get('/api/admin/consents');
    expect(await AuditLogModel.countDocuments({ action: 'admin.consents_report' })).toBe(0);
  });

  it.each([
    ['an unknown parameter', '?q=a'],
    ['the filter of the people list', '?legal=pending'],
    ['an operator object', '?q[$ne]=x'],
  ])('answers 400 for %s - it takes nothing', async (_label, query) => {
    const { cookie, userId } = await registerAdmin();
    const res = await report(cookie, query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(
      await AuditLogModel.countDocuments({ actorUserId: userId, action: 'admin.consents_report' }),
    ).toBe(0);
  });
});

describe('GET /api/admin/consents - the accounts', () => {
  it('names the versions in force, and counts only the admin when nobody else is here', async () => {
    const { cookie } = await registerAdmin();
    const res = await report(cookie);
    expect(res.status).toBe(200);
    expect(res.body.current).toEqual({
      terms: CURRENT_LEGAL_VERSIONS.terms,
      privacy: CURRENT_LEGAL_VERSIONS.privacy,
      risk: CURRENT_LEGAL_VERSIONS.risk,
    });
    expect(res.body.accounts).toEqual({ total: 1, open: 1, closed: 0 });
    expect(res.body.documents.terms).toEqual({
      accepted: 1,
      older: 0,
      never: 0,
      versions: [{ version: CURRENT_LEGAL_VERSIONS.terms, count: 1 }],
    });
    expect(res.body.bots.all).toEqual({ total: 0, current: 0, older: 0, none: 0 });
    expect(res.body.evidence).toEqual({ accountsWithoutProof: 0 });
  });

  // Every way an account can stand on the two documents.
  const STANDINGS: Record<string, unknown>[] = [
    {},
    { termsVersion: OLD },
    { privacyVersion: OLD },
    { termsVersion: OLD, privacyVersion: OLD },
    { termsVersion: undefined },
    { privacyVersion: undefined },
    { termsVersion: undefined, privacyVersion: undefined },
    { termsVersion: '2999-01-01' },
    { status: 'suspended', termsVersion: OLD },
  ];

  it('counts every standing the way the gate and an independent count do', async () => {
    const { cookie } = await registerAdmin();
    const people = [];
    for (const extra of STANDINGS) people.push(await seedUser(extra));
    people.push((await UserModel.findOne({ role: 'admin' }))!);

    const everyone = people;
    const tally = (document: 'terms' | 'privacy') => {
      const field = document === 'terms' ? 'termsVersion' : 'privacyVersion';
      const currentVersion = CURRENT_LEGAL_VERSIONS[document];
      const versions = everyone.map((u) => u[field] ?? null);
      return {
        accepted: versions.filter((v) => v === currentVersion).length,
        never: versions.filter((v) => v === null).length,
        older: versions.filter((v) => v !== null && v !== currentVersion).length,
      };
    };

    const res = await report(cookie);
    const closed = everyone.filter((u) => legalPendingOf(u).length > 0).length;
    expect(res.body.accounts).toEqual({
      total: everyone.length,
      open: everyone.length - closed,
      closed,
    });
    // Neither side is empty, or the check proves little.
    expect(closed).toBeGreaterThan(0);
    expect(closed).toBeLessThan(everyone.length);
    for (const document of ['terms', 'privacy'] as const) {
      const { versions, ...counts } = res.body.documents[document] as {
        versions: { version: string; count: number }[];
        accepted: number;
        older: number;
        never: number;
      };
      expect(counts).toEqual(tally(document));
      expect(counts.accepted + counts.older + counts.never).toBe(everyone.length);
      expect(versions.reduce((sum, v) => sum + v.count, 0)).toBe(everyone.length - counts.never);
      // Newest first.
      expect(versions.map((v) => v.version)).toEqual(
        [...versions.map((v) => v.version)].sort().reverse(),
      );
    }
  });

  it('says the same as the filter of the people list, the way the list applies it', async () => {
    const { cookie } = await registerAdmin();
    for (const extra of STANDINGS) await seedUser(extra);
    await seedUser({ status: 'closing', termsVersion: OLD });
    const res = await report(cookie);
    const counted = { status: { $ne: 'closing' as const } };
    const [pending, current] = await Promise.all([
      UserModel.countDocuments({ $and: [legalPendingFilter(), counted] }),
      UserModel.countDocuments({ $and: [legalCurrentFilter(), counted] }),
    ]);
    expect(res.body.accounts.closed).toBe(pending);
    expect(res.body.accounts.open).toBe(current);
    expect(pending + current).toBe(await UserModel.countDocuments(counted));
  });

  it('does not count an account that is being deleted', async () => {
    const { cookie } = await registerAdmin();
    await seedUser({ status: 'closing', termsVersion: OLD });
    await seedUser({ status: 'closing', termsVersion: undefined, privacyVersion: undefined });
    const res = await report(cookie);
    expect(res.body.accounts).toEqual({ total: 1, open: 1, closed: 0 });
    expect(res.body.documents.terms.older).toBe(0);
    expect(res.body.documents.terms.never).toBe(0);
  });

  it('counts suspended accounts and unverified accounts - the gate closes them too', async () => {
    const { cookie } = await registerAdmin();
    await seedUser({ status: 'suspended', termsVersion: OLD });
    await seedUser({ emailVerified: false, termsVersion: undefined });
    const res = await report(cookie);
    expect(res.body.accounts).toEqual({ total: 3, open: 1, closed: 2 });
  });

  it('names a version only when it has the shape the product writes', async () => {
    const { cookie } = await registerAdmin();
    await seedUser({ termsVersion: '<i>abc</i>' });
    await seedUser({ termsVersion: OLD });
    const res = await report(cookie);
    expect(res.body.documents.terms.older).toBe(2);
    expect(res.body.documents.terms.versions.map((v: { version: string }) => v.version)).toEqual([
      CURRENT_LEGAL_VERSIONS.terms,
      OLD,
    ]);
    expect(JSON.stringify(res.body)).not.toContain('<i>');
  });
});

describe('GET /api/admin/consents - the bots', () => {
  const seedStrategy = async (adminCookie: string) =>
    (
      await request(app)
        .post('/api/admin/bots')
        .set('Cookie', adminCookie)
        .send({ key: 'btc-1d-s1', name: 'BTC', symbol: 'BTCUSDT', timeframe: '1D' })
    ).body.bot as { id: string };

  /** A bot of its own person, with the risk disclosure rows given (one per version). */
  const seedBot = async (
    strategyId: string,
    status: 'active' | 'paused' | 'disabled',
    riskVersions: string[],
  ) => {
    const owner = await seedUser();
    const connection = await ConnectionModel.create({
      userId: owner._id,
      botId: strategyId,
      account: connectionAccountFixture(),
      status,
    });
    for (const version of riskVersions) {
      await ConsentModel.create({
        userId: owner._id,
        document: 'risk',
        version,
        via: 'bot_start',
        connectionId: connection._id,
        strategyId,
        exchange: 'binance',
      });
    }
    return connection;
  };

  it('splits the bots by the risk disclosure on record: the current one, an older one, none', async () => {
    const { cookie } = await registerAdmin();
    const strategy = await seedStrategy(cookie);
    const risk = CURRENT_LEGAL_VERSIONS.risk;
    await seedBot(strategy.id, 'active', [risk]);
    await seedBot(strategy.id, 'active', [risk]);
    await seedBot(strategy.id, 'active', [OLD]);
    await seedBot(strategy.id, 'active', []);
    await seedBot(strategy.id, 'paused', [OLD]);
    await seedBot(strategy.id, 'paused', []);
    await seedBot(strategy.id, 'disabled', [risk]);

    const res = await report(cookie);
    expect(res.body.bots.all).toEqual({ total: 7, current: 3, older: 2, none: 2 });
    expect(res.body.bots.running).toEqual({ total: 4, current: 2, older: 1, none: 1 });
  });

  it('counts a bot once when it has the old and the current text on record', async () => {
    const { cookie } = await registerAdmin();
    const strategy = await seedStrategy(cookie);
    await seedBot(strategy.id, 'active', [OLD, CURRENT_LEGAL_VERSIONS.risk]);
    const res = await report(cookie);
    expect(res.body.bots.all).toEqual({ total: 1, current: 1, older: 0, none: 0 });
  });

  it('does not count the proof of a bot that is gone', async () => {
    const { cookie } = await registerAdmin();
    const strategy = await seedStrategy(cookie);
    const gone = await seedBot(strategy.id, 'active', [CURRENT_LEGAL_VERSIONS.risk]);
    await seedBot(strategy.id, 'active', []);
    await ConnectionModel.deleteOne({ _id: gone._id });
    // The row stays - the evidence is kept - but there is no bot for it to count.
    expect(await ConsentModel.countDocuments({ document: 'risk' })).toBe(1);

    const res = await report(cookie);
    expect(res.body.bots.all).toEqual({ total: 1, current: 0, older: 0, none: 1 });
  });

  it('is all zeros when nobody runs a bot', async () => {
    const { cookie } = await registerAdmin();
    const res = await report(cookie);
    expect(res.body.bots).toEqual({
      all: { total: 0, current: 0, older: 0, none: 0 },
      running: { total: 0, current: 0, older: 0, none: 0 },
    });
  });
});

describe('GET /api/admin/consents - the evidence', () => {
  it('finds no gap where every account has the rows of what it says it accepted', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser();
    await proveAcceptance(person._id, CURRENT_LEGAL_VERSIONS.terms, CURRENT_LEGAL_VERSIONS.privacy);
    const old = await seedUser({ termsVersion: OLD, privacyVersion: OLD });
    await proveAcceptance(old._id, OLD, OLD);
    const res = await report(cookie);
    // The admin registered through the product has its rows; the two seeded people have theirs.
    expect(res.body.evidence).toEqual({ accountsWithoutProof: 0 });
  });

  it('counts an account that says it accepted and has no row to show for it', async () => {
    const { cookie } = await registerAdmin();
    await seedUser();
    const res = await report(cookie);
    expect(res.body.evidence).toEqual({ accountsWithoutProof: 1 });
  });

  it('counts an account with a row for one document but not the other', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser();
    await ConsentModel.create({
      userId: person._id,
      document: 'terms',
      version: CURRENT_LEGAL_VERSIONS.terms,
      via: 'accept',
    });
    expect((await report(cookie)).body.evidence).toEqual({ accountsWithoutProof: 1 });
  });

  it('counts an account whose rows are for another version than the one it remembers', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser();
    await proveAcceptance(person._id, OLD, OLD);
    expect((await report(cookie)).body.evidence).toEqual({ accountsWithoutProof: 1 });
  });

  it("does not take another person's rows as proof", async () => {
    const { cookie } = await registerAdmin();
    const first = await seedUser();
    await seedUser();
    await proveAcceptance(first._id, CURRENT_LEGAL_VERSIONS.terms, CURRENT_LEGAL_VERSIONS.privacy);
    expect((await report(cookie)).body.evidence).toEqual({ accountsWithoutProof: 1 });
  });

  it('does not count an account that never accepted anything - it claims nothing to prove', async () => {
    const { cookie } = await registerAdmin();
    await seedUser({ termsVersion: undefined, privacyVersion: undefined });
    expect((await report(cookie)).body.evidence).toEqual({ accountsWithoutProof: 0 });
  });

  it('does not count an account that is being deleted', async () => {
    const { cookie } = await registerAdmin();
    await seedUser({ status: 'closing' });
    expect((await report(cookie)).body.evidence).toEqual({ accountsWithoutProof: 0 });
  });
});

describe('looking at the report is recorded', () => {
  it('records the look, with the counts at that moment and nothing else', async () => {
    const { cookie, userId } = await registerAdmin();
    await seedUser({ termsVersion: OLD });
    expect((await report(cookie)).status).toBe(200);
    const entry = await waitForAuditEntry({
      action: 'admin.consents_report',
      actorUserId: userId,
    });
    expect(entry.outcome).toBe('success');
    expect(entry.metadata).toEqual({ accounts: 2, closed: 1 });
    expect(entry.targetId).toBeUndefined();
  });

  it('records a look made with a very long User-Agent, cut to what the log stores', async () => {
    const { cookie, userId } = await registerAdmin();
    expect((await report(cookie).set('User-Agent', 'A'.repeat(1000))).status).toBe(200);
    const entry = await waitForAuditEntry({
      action: 'admin.consents_report',
      actorUserId: userId,
    });
    expect(entry.userAgent).toHaveLength(400);
  });

  it('answers nothing when the look cannot be written down', async () => {
    const { cookie } = await registerAdmin();
    await seedUser({ displayName: 'Unrecorded Person' });
    const original = AuditLogModel.create.bind(AuditLogModel);
    const refuseAdminLooks = vi
      .spyOn(AuditLogModel, 'create')
      .mockImplementation(((doc: { action?: string }) =>
        doc.action?.startsWith('admin.') === true
          ? Promise.reject(new Error('the log is down'))
          : original(doc as never)) as never);
    try {
      const res = await report(cookie);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: expect.any(String) } });
      expect(res.body.accounts).toBeUndefined();
    } finally {
      refuseAdminLooks.mockRestore();
    }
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

  it('is counts only: no address, name, id, hash or secret, whatever the accounts hold', async () => {
    const { cookie } = await registerAdmin();
    const victim = await seedUser({
      email: 'victim.should.not.leak@example.com',
      displayName: 'DISPLAY-NAME-SHOULD-NOT-LEAK',
      passwordHash: '$argon2id$HASH-SHOULD-NOT-LEAK',
      twoFactorSecret: { v: 1, iv: 'aXY=', ciphertext: 'U0VDUkVU', tag: 'dGFn' },
      termsVersion: OLD,
    });
    await proveAcceptance(victim._id, OLD, CURRENT_LEGAL_VERSIONS.privacy);
    await ConsentModel.create({
      userId: victim._id,
      document: 'risk',
      version: OLD,
      via: 'bot_start',
      connectionId: new Types.ObjectId(),
      ip: '198.51.100.77',
      userAgent: 'RAW-USER-AGENT-SHOULD-NOT-LEAK',
    });

    const res = await report(cookie);
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    for (const secret of [
      'should.not.leak',
      'SHOULD-NOT-LEAK',
      victim.id,
      '198.51.100.77',
      '$argon2',
    ])
      expect(text).not.toContain(secret);
    expect(text).not.toContain('@');
  });

  it('pins every key of the answer: a new field is a decision, not an accident', async () => {
    const { cookie } = await registerAdmin();
    const res = await report(cookie);
    expect([...keysOf(res.body)].sort()).toEqual(
      [
        'accepted',
        'accounts',
        'accountsWithoutProof',
        'all',
        'bots',
        'closed',
        'count',
        'current',
        'documents',
        'evidence',
        'never',
        'none',
        'older',
        'open',
        'privacy',
        'risk',
        'running',
        'terms',
        'total',
        'version',
        'versions',
      ].sort(),
    );
  });

  it('reads only fields of the account and of the consents that the personal-data map classifies', () => {
    // The report is built from `status`, `termsVersion` and `privacyVersion` of the accounts and from the
    // `consents` collection, and gives back counts of them - never a value of another person's row.
    const account = PERSONAL_DATA_MAP['User'];
    expect(account?.kind).toBe('person');
    if (account?.kind !== 'person') return;
    for (const field of ['status', 'termsVersion', 'privacyVersion']) {
      expect(account.fields[field], `${field} is classified`).toBeDefined();
    }
    const consents = PERSONAL_DATA_MAP['Consent'];
    expect(consents?.kind).toBe('person');
    if (consents?.kind !== 'person') return;
    for (const field of ['userId', 'document', 'version', 'connectionId']) {
      expect(consents.fields[field], `${field} is classified`).toBeDefined();
    }
  });
});
