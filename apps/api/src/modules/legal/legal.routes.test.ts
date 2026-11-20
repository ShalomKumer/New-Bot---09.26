import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { createApp } from '../../app.js';
import {
  ACCEPTED_LEGAL,
  acceptedLegalFlags,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { hashPassword } from '../auth/password/password.js';
import { UserModel } from '../users/user.model.js';
import { ConsentModel } from './consent.model.js';

useMemoryMongo();

afterEach(() => {
  vi.restoreAllMocks();
});

const env = createTestEnv();
const app = createApp({ env, logger: createTestLogger(env), isDatabaseConnected: () => true });

const PASSWORD = 'correct horse battery staple';
const OLD = '2020-01-01';

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

const register = (body: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/auth/register')
    .set('User-Agent', 'legal-test/1.0')
    .send({
      email: 'shalom@example.com',
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
      ...body,
    });

/**
 * An account the way "continue with Google" leaves a new one: it exists, it is verified, and it has
 * accepted nothing. Signs in with a password the test sets, which reaches the same state of the gate.
 */
const accountWithoutConsent = async (overrides: Record<string, unknown> = {}) => {
  const user = await UserModel.create({
    email: 'google@example.com',
    displayName: 'Google Person',
    passwordHash: await hashPassword(PASSWORD),
    emailVerified: true,
    ...overrides,
  });
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: 'google@example.com', password: PASSWORD });
  expect(res.status).toBe(200);
  return { userId: user.id as string, cookie: cookieHeader(res) };
};

const accept = (cookie: string, body: Record<string, unknown> = ACCEPTED_LEGAL) =>
  request(app).post('/api/legal/accept').set('Cookie', cookie).send(body);

const rowsOf = (userId: string) => ConsentModel.find({ userId }).sort({ document: 1 }).lean();

describe('POST /api/auth/register - the documents', () => {
  it.each([
    ['without the legal field', { legal: undefined }],
    ['with only the terms', { legal: { terms: CURRENT_LEGAL_VERSIONS.terms } }],
    ['with only the privacy policy', { legal: { privacy: CURRENT_LEGAL_VERSIONS.privacy } }],
    ['with an empty legal field', { legal: {} }],
    ['with a version that is not a date', { legal: { terms: 'latest', privacy: 'latest' } }],
    [
      'with the risk disclosure slipped in',
      { legal: { ...ACCEPTED_LEGAL, risk: CURRENT_LEGAL_VERSIONS.risk } },
    ],
    ['with a boolean instead of versions', { legal: true }],
  ])('refuses %s, and creates no account', async (_name, body) => {
    const res = await register(body);

    expect(res.status).toBe(400);
    expect(await UserModel.countDocuments()).toBe(0);
    expect(await ConsentModel.countDocuments()).toBe(0);
  });

  it.each([
    ['the terms', { terms: OLD, privacy: CURRENT_LEGAL_VERSIONS.privacy }],
    ['the privacy policy', { terms: CURRENT_LEGAL_VERSIONS.terms, privacy: OLD }],
    ['a version nobody published yet', { terms: '2999-01-01', privacy: '2999-01-01' }],
  ])(
    'answers 409 when %s on the page is not the one in force, and creates nothing',
    async (_n, legal) => {
      const res = await register({ legal });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('LEGAL_VERSION_OUTDATED');
      expect(await UserModel.countDocuments()).toBe(0);
      expect(await ConsentModel.countDocuments()).toBe(0);
    },
  );

  it('says the texts moved, not that the address is taken, when both are true', async () => {
    await register();

    const res = await register({ legal: { ...ACCEPTED_LEGAL, terms: OLD } });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LEGAL_VERSION_OUTDATED');
  });

  it('records what was accepted - the evidence first - and opens the account', async () => {
    const res = await register();

    expect(res.status).toBe(201);
    expect(res.body.user.legalPending).toEqual([]);
    const userId = res.body.user.id as string;
    const rows = await rowsOf(userId);
    expect(rows.map((r) => [r.document, r.version, r.via])).toEqual([
      ['privacy', CURRENT_LEGAL_VERSIONS.privacy, 'register'],
      ['terms', CURRENT_LEGAL_VERSIONS.terms, 'register'],
    ]);
    expect(rows[0]?.userAgent).toBe('legal-test/1.0');
    expect(rows[0]?.ip).toBeTruthy();
    expect(rows[0]?.connectionId).toBeUndefined();
    const stored = await UserModel.findById(userId);
    expect(stored?.termsVersion).toBe(CURRENT_LEGAL_VERSIONS.terms);
    expect(stored?.privacyVersion).toBe(CURRENT_LEGAL_VERSIONS.privacy);
    const entry = await waitForAuditEntry({ action: 'legal.accept', actorUserId: userId });
    expect(entry.metadata).toMatchObject({ via: 'register' });
  });

  it('creates no account when the evidence cannot be written - and the same form works when it is sent again', async () => {
    vi.spyOn(ConsentModel, 'create').mockRejectedValueOnce(new Error('disk is full') as never);

    const failed = await register();

    expect(failed.status).toBe(500);
    // Nothing half-made: no account to be stuck behind. (A row may be there for the id it would have
    // had - harmless; the retry gets a new id.)
    expect(await UserModel.countDocuments()).toBe(0);

    const again = await register();

    expect(again.status).toBe(201);
    expect(again.body.user.legalPending).toEqual([]);
    expect(await ConsentModel.countDocuments({ userId: again.body.user.id })).toBe(2);
  });

  it('writes the evidence before the account exists, and the account with its flags in one write', async () => {
    const order: string[] = [];
    const create = ConsentModel.create.bind(ConsentModel);
    vi.spyOn(ConsentModel, 'create').mockImplementation(((...args: unknown[]) => {
      order.push('consent');
      return (create as (...a: unknown[]) => unknown)(...args);
    }) as never);
    const createUser = UserModel.create.bind(UserModel);
    vi.spyOn(UserModel, 'create').mockImplementation(((...args: unknown[]) => {
      order.push('user');
      return (createUser as (...a: unknown[]) => unknown)(...args);
    }) as never);

    await register();

    expect(order).toEqual(['consent', 'consent', 'user']);
    const stored = await UserModel.findOne({ email: 'shalom@example.com' });
    expect(stored?.termsVersion).toBe(CURRENT_LEGAL_VERSIONS.terms);
  });

  it('leaves a row for an account that was never made when the address is taken between the check and the write', async () => {
    // The address is free when looked at, and taken by the time the account is written.
    const createUser = UserModel.create.bind(UserModel);
    vi.spyOn(UserModel, 'create').mockImplementationOnce((async (...args: unknown[]) => {
      await createUser({
        email: 'shalom@example.com',
        displayName: 'First',
        passwordHash: 'x'.repeat(40),
      } as never);
      return (createUser as (...a: unknown[]) => unknown)(...args);
    }) as never);

    const res = await register();

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
    expect(await UserModel.countDocuments()).toBe(1);
    // Harmless, and documented: the evidence of a click whose account lost the race.
    expect(await ConsentModel.countDocuments({ via: 'register' })).toBe(2);
  });
});

describe('POST /api/legal/accept', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app).post('/api/legal/accept').send(ACCEPTED_LEGAL);

    expect(res.status).toBe(401);
    expect(await ConsentModel.countDocuments()).toBe(0);
  });

  it('opens an account that had accepted nothing, and records how', async () => {
    const { userId, cookie } = await accountWithoutConsent();

    const res = await accept(cookie);

    expect(res.status).toBe(200);
    expect(res.body.user.legalPending).toEqual([]);
    const rows = await rowsOf(userId);
    expect(rows.map((r) => [r.document, r.via])).toEqual([
      ['privacy', 'accept'],
      ['terms', 'accept'],
    ]);
    const stored = await UserModel.findById(userId);
    expect(stored?.termsVersion).toBe(CURRENT_LEGAL_VERSIONS.terms);
    expect(stored?.privacyVersion).toBe(CURRENT_LEGAL_VERSIONS.privacy);
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookie)).body.user.legalPending,
    ).toEqual([]);
  });

  it('works for an account whose email is not verified yet', async () => {
    const { cookie } = await accountWithoutConsent({ emailVerified: false });

    const res = await accept(cookie);

    expect(res.status).toBe(200);
  });

  it.each([
    ['the terms', { ...ACCEPTED_LEGAL, terms: OLD }],
    ['the privacy policy', { ...ACCEPTED_LEGAL, privacy: OLD }],
  ])('answers 409 when %s shown was not in force, and records nothing', async (_n, body) => {
    const { userId, cookie } = await accountWithoutConsent();

    const res = await accept(cookie, body);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LEGAL_VERSION_OUTDATED');
    expect(await rowsOf(userId)).toHaveLength(0);
    expect((await UserModel.findById(userId))?.termsVersion).toBeUndefined();
  });

  it.each([
    ['nothing', {}],
    ['only the terms', { terms: CURRENT_LEGAL_VERSIONS.terms }],
    ['another field', { ...ACCEPTED_LEGAL, userId: '507f1f77bcf86cd799439011' }],
    ['the risk disclosure', { ...ACCEPTED_LEGAL, risk: CURRENT_LEGAL_VERSIONS.risk }],
    ['a version that is not a date', { terms: 'latest', privacy: 'latest' }],
  ])('refuses a body with %s', async (_n, body) => {
    const { userId, cookie } = await accountWithoutConsent();

    const res = await accept(cookie, body);

    expect(res.status).toBe(400);
    expect(await rowsOf(userId)).toHaveLength(0);
  });

  it('is one acceptance when it is sent twice, one after the other or together', async () => {
    const { userId, cookie } = await accountWithoutConsent();

    const first = await accept(cookie);
    const second = await accept(cookie);
    const together = await Promise.all([accept(cookie), accept(cookie), accept(cookie)]);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(together.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(await rowsOf(userId)).toHaveLength(2);
  });

  it('records a new version beside the old one - the old row stays', async () => {
    const { userId, cookie } = await accountWithoutConsent({
      termsVersion: OLD,
      privacyVersion: CURRENT_LEGAL_VERSIONS.privacy,
    });
    await ConsentModel.create({ userId, document: 'terms', version: OLD, via: 'register' });

    const res = await accept(cookie);

    expect(res.status).toBe(200);
    const rows = await rowsOf(userId);
    expect(rows.map((r) => [r.document, r.version])).toEqual([
      ['privacy', CURRENT_LEGAL_VERSIONS.privacy],
      ['terms', OLD],
      ['terms', CURRENT_LEGAL_VERSIONS.terms],
    ]);
  });

  it('keeps the account closed when the evidence cannot be written', async () => {
    const { userId, cookie } = await accountWithoutConsent();
    vi.spyOn(ConsentModel, 'create').mockRejectedValueOnce(new Error('disk is full') as never);

    const res = await accept(cookie);

    expect(res.status).toBe(500);
    expect((await UserModel.findById(userId))?.termsVersion).toBeUndefined();
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookie)).body.user.legalPending,
    ).toEqual(['terms', 'privacy']);
  });

  it('records a header longer than the column instead of failing on it', async () => {
    const { userId, cookie } = await accountWithoutConsent();

    const res = await request(app)
      .post('/api/legal/accept')
      .set('Cookie', cookie)
      .set('User-Agent', 'x'.repeat(2000))
      .send(ACCEPTED_LEGAL);

    expect(res.status).toBe(200);
    const rows = await rowsOf(userId);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.userAgent).toHaveLength(400);
  });
});

describe('the gate on the product routes', () => {
  const PRODUCT = [
    '/api/bots',
    '/api/guides',
    '/api/guide-images/507f1f77bcf86cd799439011',
    '/api/admin/bots',
    '/api/admin/guides',
    '/api/admin/timeframes',
  ];

  it.each(PRODUCT)('closes %s to an account that accepted nothing', async (path) => {
    const { cookie } = await accountWithoutConsent();

    const res = await request(app).get(path).set('Cookie', cookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('closes it to an account that accepted only the terms, or only the privacy policy', async () => {
    const onlyTerms = await accountWithoutConsent({ termsVersion: CURRENT_LEGAL_VERSIONS.terms });
    expect(
      (await request(app).get('/api/bots').set('Cookie', onlyTerms.cookie)).body.error.code,
    ).toBe('LEGAL_CONSENT_REQUIRED');
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', onlyTerms.cookie)).body.user
        .legalPending,
    ).toEqual(['privacy']);
  });

  it('closes it again the moment a document moves on, for an account that had accepted the old one', async () => {
    const { cookie } = await accountWithoutConsent(acceptedLegalFlags());
    expect((await request(app).get('/api/bots').set('Cookie', cookie)).status).toBe(200);

    await UserModel.updateOne({ email: 'google@example.com' }, { $set: { privacyVersion: OLD } });

    const res = await request(app).get('/api/bots').set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookie)).body.user.legalPending,
    ).toEqual(['privacy']);
  });

  it('does not accept a version that is newer than the one in force as an acceptance', async () => {
    const { cookie } = await accountWithoutConsent({
      termsVersion: '2999-01-01',
      privacyVersion: '2999-01-01',
    });

    const res = await request(app).get('/api/bots').set('Cookie', cookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('opens to an account that accepted both', async () => {
    const { cookie } = await accountWithoutConsent(acceptedLegalFlags());

    for (const path of ['/api/bots', '/api/connections']) {
      expect((await request(app).get(path).set('Cookie', cookie)).status, path).toBe(200);
    }
  });

  it('still lets that person see who they are, manage the account, and sign out', async () => {
    const { cookie } = await accountWithoutConsent();

    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).get('/api/account').set('Cookie', cookie)).status).toBe(200);
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(204);
  });

  it('closes what starts a bot - and shows an account that accepted nothing the bots it already has', async () => {
    const { cookie } = await accountWithoutConsent();

    const start = await request(app).post('/api/connections').set('Cookie', cookie).send({});
    const list = await request(app).get('/api/connections').set('Cookie', cookie);

    expect(start.status).toBe(403);
    expect(start.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
    expect(list.status).toBe(200);
  });

  it('keeps the legal check ahead of the body: a start that is closed is refused as such, not as malformed', async () => {
    const { cookie } = await accountWithoutConsent();

    const res = await request(app)
      .post('/api/connections')
      .set('Cookie', cookie)
      .send({ nonsense: 1 });

    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('asks for the verified email first, as before', async () => {
    const { cookie } = await accountWithoutConsent({ emailVerified: false });

    const res = await request(app).get('/api/bots').set('Cookie', cookie);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('does not close the public routes', async () => {
    expect((await request(app).get('/health')).status).toBe(200);
  });

  it('keeps a registered account open end to end', async () => {
    const res = await register();
    const cookie = cookieHeader(res);
    await UserModel.updateOne({ email: 'shalom@example.com' }, { $set: { emailVerified: true } });

    expect((await request(app).get('/api/bots').set('Cookie', cookie)).status).toBe(200);
  });
});

describe('assertCurrent', () => {
  it('refuses to compare nothing', async () => {
    const { createLegalService } = await import('./legal.service.js');
    const legal = createLegalService({ logger: createTestLogger(env) });

    expect(() => legal.assertCurrent({})).toThrow('at least one document');
  });
});

describe('the audit trail of acceptances', () => {
  it('has one entry per time something was recorded - a replay of what is on record is not an event', async () => {
    const { userId, cookie } = await accountWithoutConsent();

    await accept(cookie);
    await waitForAuditEntry({ action: 'legal.accept', actorUserId: userId });
    await accept(cookie);
    await accept(cookie);
    // The entries are written without waiting: give a wrongly written one the time to land.
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(
      await AuditLogModel.countDocuments({ action: 'legal.accept', actorUserId: userId }),
    ).toBe(1);
  });

  it('has a new entry when a newer version is accepted', async () => {
    const { userId, cookie } = await accountWithoutConsent({
      termsVersion: OLD,
      privacyVersion: CURRENT_LEGAL_VERSIONS.privacy,
    });
    await ConsentModel.create({
      userId,
      document: 'privacy',
      version: CURRENT_LEGAL_VERSIONS.privacy,
      via: 'register',
    });

    await accept(cookie);

    await waitForAuditEntry({ action: 'legal.accept', actorUserId: userId });
  });
});
