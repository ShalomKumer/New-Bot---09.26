import request from 'supertest';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { AUDIT_ACTIONS } from '@app/shared';
import { createApp } from '../../app.js';
import { createLogger } from '../../platform/logger.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  acceptedLegalFlags,
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { PERSONAL_DATA_MAP } from '../account/data-export/personal-data-map.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { listAuditQuerySchema } from './admin-audit.schemas.js';
import { ACTOR_PROJECTION, AUDIT_PROJECTION, pageOf } from './admin-audit.service.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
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
const seedUser = async (email: string) => {
  seeded += 1;
  return UserModel.create({
    email,
    displayName: `Person ${String(seeded)}`,
    googleId: `google-${String(seeded)}`,
    emailVerified: true,
    ...acceptedLegalFlags(),
  });
};

const audit = (cookie: string, query = '') =>
  request(app).get(`/api/admin/audit${query}`).set('Cookie', cookie);

/**
 * The seeded entries live in a day of their own, long ago: the sign-ups and looks the tests make are
 * "now", so a window on that day holds exactly what a test wrote and nothing else.
 */
const DAY = Date.UTC(2020, 5, 1);
const at = (offsetMs: number): Date => new Date(DAY + offsetMs);
const WINDOW = `from=${new Date(DAY).toISOString()}&to=${new Date(DAY + 86_400_000).toISOString()}`;

interface Row {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  readonly outcome: string;
  readonly actor: { id: string; email: string | null } | null;
  readonly target: { type: string; id: string } | null;
  readonly ip: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly reason: string | null;
}
const entriesOf = (res: request.Response): Row[] => (res.body as { entries: Row[] }).entries;

describe('who may use /api/admin/audit', () => {
  it('refuses a request with no session', async () => {
    expect((await request(app).get('/api/admin/audit')).status).toBe(401);
  });

  it('refuses a signed-in user who is not an admin', async () => {
    const { cookie } = await registerUser('plain@example.com');
    expect((await audit(cookie)).status).toBe(403);
  });

  it('refuses an admin who has not turned two-factor on', async () => {
    const { cookie, userId } = await registerUser('nofactor@example.com');
    await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
    const res = await audit(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
  });

  it('is closed to an admin who has not accepted the documents in force', async () => {
    const { cookie, userId } = await registerAdmin();
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1 } });
    const res = await audit(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('keeps no answer in any cache', async () => {
    const { cookie } = await registerAdmin();
    expect((await audit(cookie)).headers['cache-control']).toBe('no-store');
  });

  it('writes nothing down for a request that was refused', async () => {
    const { cookie } = await registerUser('refused@example.com');
    await audit(cookie);
    await request(app).get('/api/admin/audit');
    expect(await AuditLogModel.countDocuments({ action: 'admin.audit_list' })).toBe(0);
  });
});

describe('GET /api/admin/audit', () => {
  it('lists the newest entry first, whose account it was made under, and what it was about', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('someone@example.com');
    const [older, newer] = await AuditLogModel.insertMany([
      {
        actorUserId: person._id,
        action: 'auth.login',
        outcome: 'failure',
        ip: '198.51.100.7',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0 Safari/537.36',
        metadata: { reason: 'wrong_password' },
        createdAt: at(1_000),
      },
      {
        actorUserId: person._id,
        action: 'admin.user_view',
        targetType: 'user',
        targetId: '507f1f77bcf86cd799439011',
        createdAt: at(2_000),
      },
    ]);

    const res = await audit(cookie, `?${WINDOW}`);
    expect(res.status).toBe(200);
    expect(res.body.nextCursor).toBeNull();
    expect(entriesOf(res)).toEqual([
      {
        id: newer!.id,
        at: at(2_000).toISOString(),
        action: 'admin.user_view',
        outcome: 'success',
        actor: { id: person.id, email: 'someone@example.com' },
        target: { type: 'user', id: '507f1f77bcf86cd799439011' },
        ip: null,
        browser: null,
        os: null,
        reason: null,
      },
      {
        id: older!.id,
        at: at(1_000).toISOString(),
        action: 'auth.login',
        outcome: 'failure',
        actor: { id: person.id, email: 'someone@example.com' },
        target: null,
        ip: '198.51.100.7',
        browser: 'Chrome',
        os: 'Windows',
        reason: 'wrong_password',
      },
    ]);
  });

  it('shows an entry nobody made, and one whose account is gone, without an address', async () => {
    const { cookie } = await registerAdmin();
    const gone = new Types.ObjectId();
    await AuditLogModel.insertMany([
      { action: 'auth.password_reset_requested', createdAt: at(1_000) },
      { actorUserId: gone, action: 'account.delete', createdAt: at(2_000) },
    ]);
    const rows = entriesOf(await audit(cookie, `?${WINDOW}`));
    expect(rows.map((r) => r.actor)).toEqual([{ id: gone.toString(), email: null }, null]);
  });

  it('answers an empty page when nothing matches', async () => {
    const { cookie } = await registerAdmin();
    const res = await audit(cookie, `?${WINDOW}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ entries: [], nextCursor: null });
  });

  it('still shows an entry whose action is no longer on the list', async () => {
    const { cookie } = await registerAdmin();
    await AuditLogModel.create({ action: 'old.removed_action', createdAt: at(1_000) });
    expect(entriesOf(await audit(cookie, `?${WINDOW}`)).map((r) => r.action)).toEqual([
      'old.removed_action',
    ]);
  });

  describe('filters', () => {
    const seedMixed = async () => {
      const one = await seedUser('one@example.com');
      const two = await seedUser('two@example.com');
      const rows = await AuditLogModel.insertMany([
        { actorUserId: one._id, action: 'auth.login', outcome: 'success', createdAt: at(1_000) },
        { actorUserId: one._id, action: 'auth.login', outcome: 'failure', createdAt: at(2_000) },
        { actorUserId: two._id, action: 'auth.login', outcome: 'failure', createdAt: at(3_000) },
        {
          actorUserId: two._id,
          action: 'account.rename',
          outcome: 'success',
          createdAt: at(4_000),
        },
        {
          actorUserId: two._id,
          action: 'admin.user_view',
          targetType: 'user',
          targetId: one.id,
          createdAt: at(5_000),
        },
        {
          actorUserId: one._id,
          action: 'connection.create',
          targetType: 'connection',
          targetId: one.id,
          createdAt: at(6_000),
        },
      ]);
      return { one, two, ids: rows.map((row) => row.id as string) };
    };
    const idsOf = (res: request.Response) => entriesOf(res).map((row) => row.id);

    it('by action', async () => {
      const { cookie } = await registerAdmin();
      const { ids } = await seedMixed();
      const res = await audit(cookie, `?${WINDOW}&action=auth.login`);
      expect(idsOf(res)).toEqual([ids[2], ids[1], ids[0]]);
    });

    it('by outcome', async () => {
      const { cookie } = await registerAdmin();
      const { ids } = await seedMixed();
      expect(idsOf(await audit(cookie, `?${WINDOW}&outcome=failure`))).toEqual([ids[2], ids[1]]);
      expect(idsOf(await audit(cookie, `?${WINDOW}&outcome=success`))).toEqual([
        ids[5],
        ids[4],
        ids[3],
        ids[0],
      ]);
    });

    it('by the person whose account it was made under', async () => {
      const { cookie } = await registerAdmin();
      const { one, ids } = await seedMixed();
      expect(idsOf(await audit(cookie, `?${WINDOW}&actor=${one.id}`))).toEqual([
        ids[5],
        ids[1],
        ids[0],
      ]);
    });

    it('by the person it was about: who looked at them, and not another kind of target with that id', async () => {
      const { cookie } = await registerAdmin();
      const { one, ids } = await seedMixed();
      // ids[5] has the same id as its target but names a connection: it is not a look at a person.
      expect(idsOf(await audit(cookie, `?${WINDOW}&target=${one.id}`))).toEqual([ids[4]]);
    });

    it('by a range of time: from is included, to is not', async () => {
      const { cookie } = await registerAdmin();
      const { ids } = await seedMixed();
      const range = (from: number, to: number) =>
        `?from=${at(from).toISOString()}&to=${at(to).toISOString()}`;
      expect(idsOf(await audit(cookie, range(2_000, 4_000)))).toEqual([ids[2], ids[1]]);
      expect(idsOf(await audit(cookie, range(2_001, 4_000)))).toEqual([ids[2]]);
      expect(
        idsOf(await audit(cookie, `?from=${at(5_000).toISOString()}&${WINDOW.split('&')[1]!}`)),
      ).toEqual([ids[5], ids[4]]);
      expect(
        idsOf(await audit(cookie, `?to=${at(2_000).toISOString()}&from=${at(0).toISOString()}`)),
      ).toEqual([ids[0]]);
    });

    it('by several at once', async () => {
      const { cookie } = await registerAdmin();
      const { two, ids } = await seedMixed();
      expect(
        idsOf(await audit(cookie, `?${WINDOW}&action=auth.login&outcome=failure&actor=${two.id}`)),
      ).toEqual([ids[2]]);
      expect(
        idsOf(await audit(cookie, `?${WINDOW}&action=auth.login&actor=${two.id}&outcome=success`)),
      ).toEqual([]);
    });

    it('lists the entries of the log itself under its own action', async () => {
      const { cookie, userId } = await registerAdmin();
      await audit(cookie);
      const res = await audit(cookie, '?action=admin.audit_list');
      expect(entriesOf(res).map((row) => row.actor?.id)).toEqual([userId]);
    });
  });

  describe('pages', () => {
    it('gives 50 at a time, newest first, and walks every entry exactly once - even when they share a moment', async () => {
      const { cookie } = await registerAdmin();
      // 130 entries in only three different milliseconds: the id has to break every tie.
      const rows = await AuditLogModel.insertMany(
        Array.from({ length: 130 }, (_, index) => ({
          action: 'auth.login' as const,
          createdAt: at(Math.floor(index / 50) * 1_000),
        })),
      );

      const seen: string[] = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const res: request.Response = await audit(
          cookie,
          `?${WINDOW}${cursor === null ? '' : `&cursor=${cursor}`}`,
        );
        expect(res.status).toBe(200);
        expect(entriesOf(res).length).toBeLessThanOrEqual(50);
        seen.push(...entriesOf(res).map((row) => row.id));
        cursor = res.body.nextCursor as string | null;
        pages += 1;
        expect(pages).toBeLessThan(10);
      } while (cursor !== null);

      expect(pages).toBe(3);
      expect(seen).toHaveLength(130);
      expect(new Set(seen).size).toBe(130);
      expect([...seen].sort()).toEqual(rows.map((row) => row.id as string).sort());
      // Newest first, and inside one moment the larger id first - the order of the index.
      const stored = new Map(rows.map((row) => [row.id as string, row]));
      const order = seen.map((id) => stored.get(id)!);
      for (let index = 1; index < order.length; index += 1) {
        const before = order[index - 1]!;
        const after = order[index]!;
        const sameMoment = before.createdAt.getTime() === after.createdAt.getTime();
        expect(
          before.createdAt.getTime() > after.createdAt.getTime() ||
            (sameMoment && String(before._id) > String(after._id)),
        ).toBe(true);
      }
    });

    it('has no next page when the entries fit exactly one', async () => {
      const { cookie } = await registerAdmin();
      await AuditLogModel.insertMany(
        Array.from({ length: 50 }, (_, index) => ({
          action: 'auth.login' as const,
          createdAt: at(index),
        })),
      );
      const res = await audit(cookie, `?${WINDOW}`);
      expect(entriesOf(res)).toHaveLength(50);
      expect(res.body.nextCursor).toBeNull();
    });

    it('walks a filter through the pages with nothing twice', async () => {
      const { cookie } = await registerAdmin();
      const person = await seedUser('walker@example.com');
      await AuditLogModel.insertMany(
        Array.from({ length: 75 }, (_, index) => ({
          actorUserId: index % 3 === 0 ? person._id : new Types.ObjectId(),
          action: (index % 2 === 0 ? 'auth.login' : 'auth.logout') as 'auth.login' | 'auth.logout',
          outcome: index % 5 === 0 ? ('failure' as const) : ('success' as const),
          createdAt: at(Math.floor(index / 10)),
        })),
      );
      const expected = await AuditLogModel.countDocuments({
        action: 'auth.login',
        outcome: 'success',
        createdAt: { $gte: at(0), $lt: at(86_400_000) },
      });
      expect(expected).toBeGreaterThan(0);

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res: request.Response = await audit(
          cookie,
          `?${WINDOW}&action=auth.login&outcome=success${cursor === null ? '' : `&cursor=${cursor}`}`,
        );
        seen.push(...entriesOf(res).map((row) => row.id));
        cursor = res.body.nextCursor as string | null;
      } while (cursor !== null);
      expect(seen).toHaveLength(expected);
      expect(new Set(seen).size).toBe(expected);
    });
  });

  describe('a query it does not understand', () => {
    const OK_ID = '507f1f77bcf86cd799439011';
    const BAD: readonly (readonly [string, string])[] = [
      ['an action that is not on the list', '?action=auth.nothing'],
      ['an action with an operator in it', '?action=$ne'],
      ['an action given twice', '?action=auth.login&action=auth.logout'],
      ['an operator object', '?actor[$ne]=x'],
      ['an outcome in capitals', '?outcome=Failure'],
      ['an outcome that does not exist', '?outcome=maybe'],
      ['an id that is not one', '?actor=abc'],
      ['an id in capitals', `?actor=${OK_ID.toUpperCase()}`],
      ['a target that is not an id', '?target=someone%40example.com'],
      ['a date with no time', '?from=2026-10-01'],
      ['a time with an offset', '?from=2026-10-01T00:00:00%2B02:00'],
      ['a time that is not a moment', '?to=2026-02-30T00:00:00.000Z'],
      ['words for a time', '?from=yesterday'],
      [
        'a range that ends before it starts',
        '?from=2026-10-02T00:00:00.000Z&to=2026-10-01T00:00:00.000Z',
      ],
      ['a range of no length', '?from=2026-10-01T00:00:00.000Z&to=2026-10-01T00:00:00.000Z'],
      ['a cursor that is not one', '?cursor=garbage'],
      ['a cursor with a short id', '?cursor=1000_abc'],
      ['a cursor with no time', `?cursor=_${OK_ID}`],
      ['a cursor with a time too long to be one', `?cursor=${'9'.repeat(16)}_${OK_ID}`],
      ['a parameter nobody asked for', '?page=2'],
      ['an empty value', '?action='],
    ];
    it.each(BAD)('refuses %s', async (_what, query) => {
      const { cookie } = await registerAdmin();
      const res = await audit(cookie, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('refuses without recording a look: nothing was seen', async () => {
      const { cookie } = await registerAdmin();
      await audit(cookie, '?action=auth.nothing');
      expect(await AuditLogModel.countDocuments({ action: 'admin.audit_list' })).toBe(0);
    });

    it('accepts a time without milliseconds and a cursor of the far future', async () => {
      const { cookie } = await registerAdmin();
      expect((await audit(cookie, '?from=2020-06-01T00:00:00Z')).status).toBe(200);
      expect((await audit(cookie, `?cursor=${'9'.repeat(15)}_${OK_ID}`)).status).toBe(200);
    });
  });
});

describe('a look is recorded', () => {
  it("records which filters were used, never a person but as the look's target, and never itself in its own answer", async () => {
    const { cookie, userId } = await registerAdmin();
    const person = await seedUser('looked.at@example.com');

    const first = await audit(
      cookie,
      `?action=auth.login&outcome=failure&actor=${person.id}&${WINDOW}`,
    );
    expect(first.status).toBe(200);
    // The look is written before the answer, so it is not in the answer it belongs to.
    expect(entriesOf(first).map((row) => row.action)).not.toContain('admin.audit_list');

    const recorded = await waitForAuditEntry({ action: 'admin.audit_list', actorUserId: userId });
    expect(recorded.outcome).toBe('success');
    expect(recorded.targetType).toBe('user');
    expect(recorded.targetId).toBe(person.id);
    expect(recorded.metadata).toEqual({
      action: 'auth.login',
      outcome: 'failure',
      from: new Date(DAY).toISOString(),
      to: new Date(DAY + 86_400_000).toISOString(),
      byPerson: true,
      aboutPerson: false,
      paged: false,
      returned: 0,
    });
    expect(JSON.stringify(recorded.metadata)).not.toContain('looked.at@example.com');

    // The next look shows the first.
    const second = await audit(cookie, '?action=admin.audit_list');
    expect(entriesOf(second)).toHaveLength(1);
    expect(entriesOf(second)[0]!.target).toEqual({ type: 'user', id: person.id });
  });

  it('names no person when none was asked about, and says a page after the first was a page', async () => {
    const { cookie, userId } = await registerAdmin();
    await audit(cookie, `?cursor=1000_${'a'.repeat(24)}`);
    const recorded = await waitForAuditEntry({ action: 'admin.audit_list', actorUserId: userId });
    expect(recorded.targetType).toBeUndefined();
    expect(recorded.targetId).toBeUndefined();
    expect((recorded.metadata as { paged: boolean }).paged).toBe(true);
  });

  it('records a look at who looked at a person, as a look at that person', async () => {
    const { cookie, userId } = await registerAdmin();
    const person = await seedUser('watched@example.com');
    await audit(cookie, `?target=${person.id}`);
    const recorded = await waitForAuditEntry({ action: 'admin.audit_list', actorUserId: userId });
    expect(recorded.targetId).toBe(person.id);
    expect((recorded.metadata as { aboutPerson: boolean }).aboutPerson).toBe(true);
  });

  it('records a look at two different persons as a look at each, so neither is missed when asking who looked', async () => {
    const { cookie, userId } = await registerAdmin();
    const account = await seedUser('account@example.com');
    const aboutWhom = await seedUser('about@example.com');

    const res = await audit(cookie, `?actor=${account.id}&target=${aboutWhom.id}`);
    expect(res.status).toBe(200);

    const looks = await AuditLogModel.find({ action: 'admin.audit_list', actorUserId: userId });
    expect(looks.map((look) => look.targetId).sort()).toEqual([account.id, aboutWhom.id].sort());
    for (const look of looks) {
      expect(look.targetType).toBe('user');
      expect(look.metadata).toMatchObject({ byPerson: true, aboutPerson: true });
    }

    // And asking "who looked at them" finds it for either of the two.
    for (const person of [account, aboutWhom]) {
      const found = await audit(cookie, `?target=${person.id}&action=admin.audit_list`);
      expect(entriesOf(found).length).toBeGreaterThanOrEqual(1);
    }
  });

  it('records one entry, not two, when the same person is named twice', async () => {
    const { cookie, userId } = await registerAdmin();
    const person = await seedUser('same@example.com');
    await audit(cookie, `?actor=${person.id}&target=${person.id}`);
    expect(
      await AuditLogModel.countDocuments({ action: 'admin.audit_list', actorUserId: userId }),
    ).toBe(1);
  });

  it('records a look made with a very long User-Agent, cut to what the log stores', async () => {
    const { cookie, userId } = await registerAdmin();
    expect((await audit(cookie).set('User-Agent', 'A'.repeat(1000))).status).toBe(200);
    const recorded = await waitForAuditEntry({ action: 'admin.audit_list', actorUserId: userId });
    expect(recorded.userAgent).toHaveLength(400);
  });

  it('answers nothing when the look cannot be written down', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('unrecorded@example.com');
    await AuditLogModel.create({ actorUserId: person._id, action: 'auth.login', createdAt: at(1) });
    const original = AuditLogModel.create.bind(AuditLogModel);
    const refuseAdminLooks = vi
      .spyOn(AuditLogModel, 'create')
      .mockImplementation(((doc: { action?: string }) =>
        doc.action?.startsWith('admin.') === true
          ? Promise.reject(new Error('the log is down'))
          : original(doc as never)) as never);
    try {
      const res = await audit(cookie, `?${WINDOW}`);
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: expect.any(String) } });
      expect(JSON.stringify(res.body)).not.toContain('unrecorded@example.com');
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

  const seedWithSecrets = async () => {
    const person = await seedUser('victim@example.com');
    await AuditLogModel.insertMany([
      {
        actorUserId: person._id,
        action: 'account.email_change',
        ip: '198.51.100.9',
        userAgent: 'RAW-USER-AGENT-TEXT-SHOULD-NOT-LEAK Chrome/126.0 Windows NT 10.0',
        metadata: {
          reason: 'wrong_password',
          from: 'old.address.should.not.leak@example.com',
          to: 'new.address.should.not.leak@example.com',
          note: 'METADATA-SHOULD-NOT-LEAK',
          familyId: 'FAMILY-ID-SHOULD-NOT-LEAK',
          exchangeUid: 'UID-SHOULD-NOT-LEAK',
          nested: { deeper: 'NESTED-SHOULD-NOT-LEAK' },
        },
        createdAt: at(1_000),
      },
      {
        actorUserId: person._id,
        action: 'connection.key_replace',
        targetType: 'connection',
        targetId: '507f1f77bcf86cd799439011',
        metadata: {
          fromExchangeUid: 'FROM-UID-SHOULD-NOT-LEAK',
          toExchangeUid: 'TO-UID-SHOULD-NOT-LEAK',
        },
        createdAt: at(2_000),
      },
    ]);
    return person;
  };
  const SECRETS = [
    'RAW-USER-AGENT-TEXT-SHOULD-NOT-LEAK',
    'old.address.should.not.leak',
    'new.address.should.not.leak',
    'METADATA-SHOULD-NOT-LEAK',
    'FAMILY-ID-SHOULD-NOT-LEAK',
    'UID-SHOULD-NOT-LEAK',
    'NESTED-SHOULD-NOT-LEAK',
  ];

  it('is not in the answer: no free-form detail, no raw browser text', async () => {
    const { cookie } = await registerAdmin();
    await seedWithSecrets();
    const res = await audit(cookie, `?${WINDOW}`);
    expect(res.status).toBe(200);
    expect(entriesOf(res)).toHaveLength(2);
    const text = JSON.stringify(res.body);
    for (const secret of SECRETS) expect(text).not.toContain(secret);
    for (const forbidden of [
      'metadata',
      'userAgent',
      'actorUserId',
      'targetId',
      'targetType',
      'createdAt',
      '_id',
      '__v',
      'passwordHash',
    ]) {
      expect(keysOf(res.body).has(forbidden)).toBe(false);
    }
  });

  it('has exactly the keys it is meant to, in every part of a page', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedWithSecrets();
    const res = await audit(cookie, `?${WINDOW}&actor=${person.id}`);
    expect(Object.keys(res.body).sort()).toEqual(['entries', 'nextCursor']);
    for (const entry of entriesOf(res)) {
      expect(Object.keys(entry).sort()).toEqual([
        'action',
        'actor',
        'at',
        'browser',
        'id',
        'ip',
        'os',
        'outcome',
        'reason',
        'target',
      ]);
      expect(Object.keys(entry.actor ?? {}).sort()).toEqual(['email', 'id']);
    }
    expect(Object.keys(entriesOf(res)[0]!.target ?? {}).sort()).toEqual(['id', 'type']);
  });

  it('shows nothing of the account an entry was made under but its address, whatever the account holds', async () => {
    const { cookie } = await registerAdmin();
    const victim = await seedUser('victim.account@example.com');
    await UserModel.updateOne(
      { _id: victim._id },
      {
        $set: {
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$ACCOUNT-HASH-SHOULD-NOT-LEAK',
          twoFactorPendingSecret: {
            v: 1,
            iv: 'UEVORElORw==',
            ciphertext: 'ACCOUNT-PENDING-SECRET-SHOULD-NOT-LEAK',
            tag: 'UEVORElORy1UQUc=',
          },
          failedLoginCount: 3,
          lockedUntil: new Date(Date.now() + 60_000),
        },
      },
    );
    await enableTwoFactorFor(victim.id, env);
    await AuditLogModel.create({ actorUserId: victim._id, action: 'auth.login', createdAt: at(1) });

    const res = await audit(cookie, `?${WINDOW}&actor=${victim.id}`);
    expect(res.status).toBe(200);
    expect(entriesOf(res)).toHaveLength(1);
    expect(entriesOf(res)[0]!.actor).toEqual({
      id: victim.id,
      email: 'victim.account@example.com',
    });
    const text = JSON.stringify(res.body);
    for (const secret of [
      'ACCOUNT-HASH-SHOULD-NOT-LEAK',
      'ACCOUNT-PENDING-SECRET-SHOULD-NOT-LEAK',
      'argon2id',
      'failedLoginCount',
      'lockedUntil',
      'twoFactorSecret',
      'passwordHash',
      'googleId',
      'sessionVersion',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('draws the account field only from one the personal-data map allows to be given back', () => {
    const rule = PERSONAL_DATA_MAP['User'];
    expect(rule?.kind).toBe('person');
    if (rule?.kind !== 'person') return;
    expect(ACTOR_PROJECTION).toBe('email');
    for (const field of ACTOR_PROJECTION.split(' ')) {
      expect(rule.fields[field], `${field} is not in the map`).toEqual({ export: true });
    }
  });

  it('reads only these fields from the database - a new one is a decision, not an accident', () => {
    expect(AUDIT_PROJECTION.split(' ').sort()).toEqual([
      'action',
      'actorUserId',
      'createdAt',
      'ip',
      'metadata.reason',
      'outcome',
      'targetId',
      'targetType',
      'userAgent',
    ]);
  });

  it('shows a reason only when it is a short one of the kind the product writes', async () => {
    const { cookie } = await registerAdmin();
    await AuditLogModel.insertMany([
      { action: 'auth.login', metadata: { reason: 'wrong_password' }, createdAt: at(1) },
      { action: 'auth.login', metadata: { reason: 'has spaces' }, createdAt: at(2) },
      { action: 'auth.login', metadata: { reason: 'Capital' }, createdAt: at(3) },
      { action: 'auth.login', metadata: { reason: 'x'.repeat(61) }, createdAt: at(4) },
      { action: 'auth.login', metadata: { reason: { $ne: 'x' } }, createdAt: at(5) },
      { action: 'auth.login', metadata: { reason: 'someone@example.com' }, createdAt: at(6) },
      { action: 'auth.login', metadata: 'not an object', createdAt: at(7) },
      { action: 'auth.login', createdAt: at(8) },
    ]);
    const reasons = entriesOf(await audit(cookie, `?${WINDOW}`))
      .reverse()
      .map((row) => row.reason);
    expect(reasons).toEqual(['wrong_password', null, null, null, null, null, null, null]);
  });

  it('shows a target only when it is a kind and a name the product writes', async () => {
    const { cookie } = await registerAdmin();
    await AuditLogModel.insertMany([
      { action: 'admin.user_view', targetType: 'user', targetId: 'a'.repeat(24), createdAt: at(1) },
      { action: 'guide.saved', targetType: 'guide', targetId: 'binance', createdAt: at(2) },
      {
        action: 'auth.login',
        targetType: 'user',
        targetId: 'someone@example.com',
        createdAt: at(3),
      },
      { action: 'auth.login', targetType: 'User Kind', targetId: 'a'.repeat(24), createdAt: at(4) },
      { action: 'auth.login', targetType: 'user', targetId: 'two words', createdAt: at(5) },
      { action: 'auth.login', targetType: 'user', createdAt: at(6) },
      { action: 'auth.login', targetId: 'a'.repeat(24), createdAt: at(7) },
    ]);
    const targets = entriesOf(await audit(cookie, `?${WINDOW}`))
      .reverse()
      .map((row) => row.target);
    expect(targets).toEqual([
      { type: 'user', id: 'a'.repeat(24) },
      { type: 'guide', id: 'binance' },
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('hands on a markup-looking address of an account as the text it is', async () => {
    const { cookie } = await registerAdmin();
    const person = await seedUser('<img src=x onerror=alert(1)>@example.com');
    await AuditLogModel.create({ actorUserId: person._id, action: 'auth.login', createdAt: at(1) });
    const res = await audit(cookie, `?${WINDOW}`);
    expect(res.headers['content-type']).toContain('application/json');
    expect(entriesOf(res)[0]!.actor?.email).toBe('<img src=x onerror=alert(1)>@example.com');
  });
});

describe('what was filtered is not written to the request log', () => {
  it('keeps the person, the dates and the cursor out of every line', async () => {
    const lines: string[] = [];
    const logEnv = createTestEnv({ LOG_LEVEL: 'info' });
    const loggingApp = createApp({
      env: logEnv,
      logger: createLogger(logEnv, { write: (line: string) => void lines.push(line) }),
      isDatabaseConnected: () => true,
      mailer: createMemoryMailer(),
    });
    const { cookie } = await registerAdmin();
    const person = await seedUser('quiet.person@example.com');
    const res = await request(loggingApp)
      .get(
        `/api/admin/audit?actor=${person.id}&target=${person.id}&${WINDOW}&cursor=1000_${'b'.repeat(24)}`,
      )
      .set('Cookie', cookie);
    expect(res.status).toBe(200);
    const log = lines.join('');
    expect(log).toContain('/api/admin/audit');
    expect(log).not.toContain(person.id);
    expect(log).not.toContain('2020-06-01');
    expect(log).not.toContain('bbbbbbbb');
    expect(log).not.toContain('"query"');
  });
});

describe('every way to ask is an index walk, in the order of the log', () => {
  /** Every `stage` and index name anywhere in an explained plan. */
  const planOf = (node: unknown, stages = new Set<string>(), indexes = new Set<string>()) => {
    if (Array.isArray(node)) node.forEach((inner) => planOf(inner, stages, indexes));
    else if (typeof node === 'object' && node !== null) {
      for (const [key, inner] of Object.entries(node)) {
        if (key === 'stage' && typeof inner === 'string') stages.add(inner);
        if (key === 'indexName' && typeof inner === 'string') indexes.add(inner);
        planOf(inner, stages, indexes);
      }
    }
    return { stages, indexes };
  };

  const explain = async (params: Record<string, string>) => {
    const query = listAuditQuerySchema.parse(params);
    // The service's own query (not a copy of it), asked how the database would answer it.
    const explained: unknown = await pageOf(query).explain('queryPlanner');
    const winning = (explained as { queryPlanner: { winningPlan: unknown } }).queryPlanner
      .winningPlan;
    return planOf(winning);
  };

  const seedBulk = async () => {
    const people = Array.from({ length: 6 }, () => new Types.ObjectId());
    const actions = ['auth.login', 'auth.logout', 'account.rename', 'admin.user_view'] as const;
    await AuditLogModel.insertMany(
      Array.from({ length: 600 }, (_, index) => ({
        actorUserId: people[index % people.length]!,
        action: actions[index % actions.length]!,
        outcome: index % 9 === 0 ? ('failure' as const) : ('success' as const),
        ...(index % 4 === 3 ? { targetType: 'user', targetId: people[index % 3]!.toString() } : {}),
        createdAt: at(index * 1_000),
      })),
    );
    return people;
  };

  it('is served by an index and never sorts the rows itself', async () => {
    const [first] = await seedBulk();
    const from = at(0).toISOString();
    const to = at(300_000).toISOString();
    const cursor = `${String(at(400_000).getTime())}_${new Types.ObjectId().toString()}`;
    const asks: Record<string, string>[] = [
      {},
      { action: 'auth.login' },
      { outcome: 'failure' },
      { outcome: 'success' },
      { actor: first!.toString() },
      { target: first!.toString() },
      { from, to },
      { from },
      { to },
      { action: 'auth.login', outcome: 'failure' },
      { actor: first!.toString(), outcome: 'failure' },
      { actor: first!.toString(), action: 'auth.login' },
      { target: first!.toString(), action: 'admin.user_view' },
      { action: 'auth.login', from, to },
      { actor: first!.toString(), outcome: 'failure', action: 'auth.login', from, to },
    ];
    for (const ask of asks) {
      for (const params of [ask, { ...ask, cursor }]) {
        const { stages, indexes } = await explain(params);
        const label = JSON.stringify(params);
        expect(stages.has('IXSCAN'), `an index walk for ${label}`).toBe(true);
        expect(stages.has('COLLSCAN'), `no scan of the collection for ${label}`).toBe(false);
        expect(stages.has('SORT'), `no sort in memory for ${label}`).toBe(false);
        expect(indexes.size, `an index named for ${label}`).toBeGreaterThan(0);
      }
    }
  });

  it('uses the index that matches the question', async () => {
    const [first] = await seedBulk();
    expect((await explain({ action: 'auth.login' })).indexes).toEqual(
      new Set(['action_1_createdAt_-1__id_-1']),
    );
    expect((await explain({ actor: first!.toString() })).indexes).toEqual(
      new Set(['actorUserId_1_createdAt_-1__id_-1']),
    );
    expect((await explain({ outcome: 'failure' })).indexes).toEqual(
      new Set(['outcome_1_createdAt_-1__id_-1']),
    );
    expect((await explain({ target: first!.toString() })).indexes).toEqual(
      new Set(['targetId_1_createdAt_-1__id_-1']),
    );
    expect((await explain({})).indexes).toEqual(new Set(['createdAt_-1__id_-1']));
  });
});

describe('the list of actions', () => {
  it('holds the action of every look the operator can make', () => {
    for (const action of [
      'admin.audit_list',
      'admin.users_list',
      'admin.user_view',
      'admin.consents_report',
      'admin.bot_numbers',
      'admin.messages_list',
      'admin.message_handled',
    ] as const) {
      expect(AUDIT_ACTIONS).toContain(action);
    }
  });
});
