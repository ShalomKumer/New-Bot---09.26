import request from 'supertest';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { PERSONAL_DATA_MAP } from '../account/data-export/personal-data-map.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { UserModel } from '../users/user.model.js';
import { listMessagesQuerySchema, MESSAGES_PAGE_SIZE } from './admin-messages.schemas.js';
import { MESSAGE_PROJECTION, pageOf, SENDER_PROJECTION } from './admin-messages.service.js';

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

const registerAdmin = async (email = 'admin@example.com') => {
  const { cookie, userId } = await registerUser(email);
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  await enableTwoFactorFor(userId, env);
  return { cookie, userId };
};

const inbox = (cookie: string, query = '') =>
  request(app).get(`/api/admin/messages${query}`).set('Cookie', cookie);
const handle = (cookie: string, id: string, body: object = {}) =>
  request(app).post(`/api/admin/messages/${id}/handled`).set('Cookie', cookie).send(body);

const at = (offsetMs: number): Date => new Date(Date.UTC(2026, 9, 1) + offsetMs);

/** A message written straight to the database, with the time of the test's choosing (the driver: `createdAt` is immutable). */
const seedMessage = async (
  extra: Record<string, unknown> = {},
  offsetMs = 0,
): Promise<{ id: string }> => {
  const row = await ContactMessageModel.create({
    email: 'visitor@example.com',
    topic: 'account',
    message: 'לא קיבלתי את המייל לאימות הכתובת',
    ...extra,
  });
  // The time of the last message is the first one's too, unless the test gave its own.
  await ContactMessageModel.collection.updateOne(
    { _id: row._id },
    {
      $set: {
        createdAt: at(offsetMs),
        ...('activityAt' in extra ? {} : { activityAt: at(offsetMs) }),
      },
    },
  );
  return { id: row._id.toString() };
};

interface Row {
  id: string;
  at: string;
  topic: string;
  message: string;
  state: string;
  handledAt: string | null;
  from: Record<string, unknown>;
}
const rows = (res: request.Response): Row[] => res.body.messages as Row[];

describe('who may use /api/admin/messages', () => {
  it('refuses a request with no session', async () => {
    expect((await request(app).get('/api/admin/messages')).status).toBe(401);
    expect(
      (
        await request(app)
          .post(`/api/admin/messages/${new Types.ObjectId().toString()}/handled`)
          .send({})
      ).status,
    ).toBe(401);
  });

  it('refuses a signed-in user who is not an admin - for both the inbox and marking', async () => {
    const { cookie } = await registerUser('plain@example.com');
    const { id } = await seedMessage();
    expect((await inbox(cookie)).status).toBe(403);
    expect((await handle(cookie, id)).status).toBe(403);
    expect((await ContactMessageModel.findById(id))?.state).toBe('open');
  });

  it('refuses an admin who has not turned two-factor on', async () => {
    const { cookie, userId } = await registerUser('nofactor@example.com');
    await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
    const { id } = await seedMessage();
    const res = await inbox(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TWO_FACTOR_REQUIRED');
    expect((await handle(cookie, id)).status).toBe(403);
  });

  it('is closed to an admin who has not accepted the documents in force', async () => {
    const { cookie, userId } = await registerAdmin();
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1 } });
    const res = await inbox(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('LEGAL_CONSENT_REQUIRED');
  });

  it('keeps no answer in any cache', async () => {
    const { cookie } = await registerAdmin();
    expect((await inbox(cookie)).headers['cache-control']).toBe('no-store');
  });
});

describe('GET /api/admin/messages', () => {
  it('is an empty list, not an error, when nobody wrote', async () => {
    const { cookie } = await registerAdmin();
    const res = await inbox(cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ messages: [], nextCursor: null });
  });

  it('lists the open ones by default, newest first, and the handled ones on request', async () => {
    const { cookie } = await registerAdmin();
    const oldest = await seedMessage({ message: 'הראשונה ביותר בתיבה הזאת' }, 1_000);
    const newest = await seedMessage({ message: 'האחרונה ביותר בתיבה הזאת' }, 3_000);
    const middle = await seedMessage({ message: 'האמצעית ביותר בתיבה הזאת' }, 2_000);
    const done = await seedMessage(
      { message: 'כבר טופלה בתיבה הזאת', state: 'handled', handledAt: at(9_000) },
      4_000,
    );

    expect(rows(await inbox(cookie)).map((row) => row.id)).toEqual([
      newest.id,
      middle.id,
      oldest.id,
    ]);
    expect(rows(await inbox(cookie, '?state=open')).map((row) => row.id)).toEqual([
      newest.id,
      middle.id,
      oldest.id,
    ]);
    const handled = rows(await inbox(cookie, '?state=handled'));
    expect(handled.map((row) => row.id)).toEqual([done.id]);
    expect(handled[0]).toMatchObject({ state: 'handled', handledAt: at(9_000).toISOString() });
  });

  it('says who wrote each one: an account (with the address read from it now) or a visitor (an address only typed)', async () => {
    const { cookie } = await registerAdmin();
    const { userId } = await registerUser('writer@example.com');
    const unverified = await registerUser('unverified@example.com');
    await UserModel.updateOne({ _id: unverified.userId }, { $set: { emailVerified: false } });
    await seedMessage({ email: undefined, userId, message: 'מחשבון מאומת בתיבה' }, 1_000);
    await seedMessage(
      { email: undefined, userId: unverified.userId, message: 'מחשבון שלא אומת בתיבה' },
      2_000,
    );
    await seedMessage({ email: 'typed@example.com', message: 'ממבקר שהקליד כתובת' }, 3_000);

    const [visitor, notVerified, verified] = rows(await inbox(cookie));
    expect(visitor?.from).toEqual({ kind: 'visitor', email: 'typed@example.com' });
    expect(notVerified?.from).toEqual({
      kind: 'account',
      userId: unverified.userId,
      email: 'unverified@example.com',
      emailVerified: false,
    });
    expect(verified?.from).toEqual({
      kind: 'account',
      userId,
      email: 'writer@example.com',
      emailVerified: true,
    });
  });

  it('follows an address the account changed, because it is never copied into the message', async () => {
    const { cookie } = await registerAdmin();
    const { userId } = await registerUser('before@example.com');
    await seedMessage({ email: undefined, userId });
    await UserModel.updateOne({ _id: userId }, { $set: { email: 'after@example.com' } });
    expect(rows(await inbox(cookie))[0]?.from).toMatchObject({ email: 'after@example.com' });
  });

  it('shows an account that is gone as an account with no address, not an error', async () => {
    const { cookie } = await registerAdmin();
    const gone = new Types.ObjectId().toString();
    await seedMessage({ email: undefined, userId: gone });
    expect(rows(await inbox(cookie))[0]?.from).toEqual({
      kind: 'account',
      userId: gone,
      email: null,
      emailVerified: null,
    });
  });

  it('gives the text as it was written - it is plain text, never markup, and the page shows it as text', async () => {
    const { cookie } = await registerAdmin();
    const text = '<img src=x onerror=alert(1)> שורה\nשנייה ושורה שלישית עם <b>תגית</b>';
    await seedMessage({ message: text });
    expect(rows(await inbox(cookie))[0]?.message).toBe(text);
  });

  describe('pages', () => {
    it('holds a page of 50 and gives the cursor of the next, to the very last message', async () => {
      const { cookie } = await registerAdmin();
      await ContactMessageModel.insertMany(
        Array.from({ length: MESSAGES_PAGE_SIZE + 5 }, (_, index) => ({
          email: `v${String(index)}@example.com`,
          topic: 'other',
          message: `הודעה מספר ${String(index)} בתיבה הזאת`,
          createdAt: at(index * 1_000),
          activityAt: at(index * 1_000),
        })),
      );
      const first = await inbox(cookie);
      expect(rows(first)).toHaveLength(MESSAGES_PAGE_SIZE);
      expect(first.body.nextCursor).toMatch(/^\d+_[0-9a-f]{24}$/);

      const second = await inbox(cookie, `?cursor=${first.body.nextCursor as string}`);
      expect(rows(second)).toHaveLength(5);
      expect(second.body.nextCursor).toBeNull();
      const all = [...rows(first), ...rows(second)].map((row) => row.id);
      expect(new Set(all).size).toBe(MESSAGES_PAGE_SIZE + 5);
    });

    it('neither skips nor repeats messages that share a millisecond', async () => {
      const { cookie } = await registerAdmin();
      await ContactMessageModel.insertMany(
        Array.from({ length: MESSAGES_PAGE_SIZE + 10 }, (_, index) => ({
          email: `v${String(index)}@example.com`,
          topic: 'other',
          message: `הודעה מספר ${String(index)} בתיבה הזאת`,
          createdAt: at(0),
          activityAt: at(0),
        })),
      );
      const first = await inbox(cookie);
      const second = await inbox(cookie, `?cursor=${first.body.nextCursor as string}`);
      const all = [...rows(first), ...rows(second)].map((row) => row.id);
      expect(all).toHaveLength(MESSAGES_PAGE_SIZE + 10);
      expect(new Set(all).size).toBe(MESSAGES_PAGE_SIZE + 10);
    });

    it('keeps the state when it pages', async () => {
      const { cookie } = await registerAdmin();
      await ContactMessageModel.insertMany([
        ...Array.from({ length: MESSAGES_PAGE_SIZE + 1 }, (_, index) => ({
          email: 'a@example.com',
          topic: 'other',
          message: `פתוחה מספר ${String(index)} בתיבה הזאת`,
          createdAt: at(index * 1_000),
          activityAt: at(index * 1_000),
        })),
        {
          email: 'b@example.com',
          topic: 'other',
          message: 'טופלה כבר בתיבה הזאת',
          state: 'handled',
          createdAt: at(1),
          activityAt: at(1),
        },
      ]);
      const first = await inbox(cookie);
      const second = await inbox(cookie, `?cursor=${first.body.nextCursor as string}`);
      expect(rows(second).every((row) => row.state === 'open')).toBe(true);
    });
  });

  describe('refuses what the schema does not allow', () => {
    const cursor = `${String(at(0).getTime())}_${new Types.ObjectId().toString()}`;
    it.each([
      ['an unknown parameter', '?sort=asc'],
      ['a state that is not one', '?state=all'],
      ['a state in the wrong case', '?state=Open'],
      ['a state given twice', '?state=open&state=handled'],
      ['an operator object as the state', '?state[$ne]=open'],
      ['a cursor that is not one', '?cursor=abc'],
      ['a cursor with a bad id', `?cursor=${String(at(0).getTime())}_zzzzzzzzzzzzzzzzzzzzzzzz`],
      ['a cursor given twice', `?cursor=${cursor}&cursor=${cursor}`],
    ])('%s -> 400', async (_label, query) => {
      const { cookie } = await registerAdmin();
      const res = await inbox(cookie, query);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });
  });
});

describe('POST /api/admin/messages/:id/handled', () => {
  it('marks an open message handled, with the moment, and says so', async () => {
    const { cookie, userId } = await registerAdmin();
    const { id } = await seedMessage();
    const before = Date.now();
    const res = await handle(cookie, id);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id, state: 'handled', handledAt: expect.any(String) });
    expect(new Date(res.body.handledAt as string).getTime()).toBeGreaterThanOrEqual(before - 1_000);

    const stored = await ContactMessageModel.findById(id).lean();
    expect(stored?.state).toBe('handled');
    expect(stored?.handledAt?.toISOString()).toBe(res.body.handledAt);
    expect(stored?.handledBy?.toString()).toBe(userId);
    // It moved from one list to the other.
    expect(rows(await inbox(cookie))).toEqual([]);
    expect(rows(await inbox(cookie, '?state=handled')).map((row) => row.id)).toEqual([id]);
  });

  it('changes only that message', async () => {
    const { cookie } = await registerAdmin();
    const { id } = await seedMessage();
    const other = await seedMessage({ message: 'אחרת לגמרי בתיבה הזאת' }, 1_000);
    await handle(cookie, id);
    expect((await ContactMessageModel.findById(other.id))?.state).toBe('open');
  });

  it('is the same when pressed twice: it keeps the first moment and the first operator', async () => {
    const { cookie, userId } = await registerAdmin();
    const second = await registerAdmin('second@example.com');
    const { id } = await seedMessage();
    const first = await handle(cookie, id);
    const again = await handle(second.cookie, id);
    expect(again.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect((await ContactMessageModel.findById(id))?.handledBy?.toString()).toBe(userId);
  });

  it('changes it once when two operators press at the same moment', async () => {
    const { cookie } = await registerAdmin();
    const second = await registerAdmin('second@example.com');
    const { id } = await seedMessage();
    const [a, b] = await Promise.all([handle(cookie, id), handle(second.cookie, id)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.handledAt).toBe(b.body.handledAt);
  });

  it('is a 404 for a message that is not there, and for an id that is not an id', async () => {
    const { cookie } = await registerAdmin();
    for (const id of [new Types.ObjectId().toString(), 'abc', '123', 'ZZZZZZZZZZZZZZZZZZZZZZZZ']) {
      const res = await handle(cookie, id);
      expect(res.status, id).toBe(404);
    }
    // And nothing was written to the log for a message that is not there.
    expect(await AuditLogModel.countDocuments({ action: 'admin.message_handled' })).toBe(0);
  });

  it('takes no body: anything in it is refused, and the message is left open', async () => {
    const { cookie } = await registerAdmin();
    const { id } = await seedMessage();
    expect((await handle(cookie, id, { state: 'open' })).status).toBe(400);
    expect((await handle(cookie, id, { handledBy: new Types.ObjectId().toString() })).status).toBe(
      400,
    );
    expect((await ContactMessageModel.findById(id))?.state).toBe('open');
  });

  it('is not driven by a form: a body that is not JSON is refused', async () => {
    const { cookie } = await registerAdmin();
    const { id } = await seedMessage();
    const res = await request(app)
      .post(`/api/admin/messages/${id}/handled`)
      .set('Cookie', cookie)
      .type('form')
      .send('x=1');
    expect(res.status).toBe(415);
    expect((await ContactMessageModel.findById(id))?.state).toBe('open');
  });

  it('is recorded before it happens, with the message as its target and nothing of its text', async () => {
    const { cookie, userId } = await registerAdmin();
    const { id } = await seedMessage({ message: 'טקסט פרטי שלא נכנס ליומן' });
    await handle(cookie, id);
    const entry = await waitForAuditEntry({ action: 'admin.message_handled', actorUserId: userId });
    expect(entry.targetType).toBe('contact_message');
    expect(entry.targetId).toBe(id);
    expect(JSON.stringify(entry.toObject())).not.toContain('טקסט פרטי');
  });

  it('changes nothing when the press cannot be written down', async () => {
    const { cookie } = await registerAdmin();
    const { id } = await seedMessage();
    const original = AuditLogModel.create.bind(AuditLogModel);
    const refuseAdminLooks = vi
      .spyOn(AuditLogModel, 'create')
      .mockImplementation(((doc: { action?: string }) =>
        doc.action?.startsWith('admin.') === true
          ? Promise.reject(new Error('the log is down'))
          : original(doc as never)) as never);
    try {
      const res = await handle(cookie, id);
      expect(res.status).toBe(500);
      expect((await ContactMessageModel.findById(id))?.state).toBe('open');
    } finally {
      refuseAdminLooks.mockRestore();
    }
  });
});

describe('every look is recorded before it is answered', () => {
  it('writes one entry under the admin: the state, whether it was a later page, how many - never a text or an address', async () => {
    const { cookie, userId } = await registerAdmin();
    await seedMessage({
      email: 'secret.sender@example.com',
      message: 'טקסט של פנייה שלא נכנס ליומן',
    });
    await seedMessage({ message: 'עוד פנייה בתיבה' }, 1_000);
    await inbox(cookie, '?state=open');
    const entry = await waitForAuditEntry({ action: 'admin.messages_list', actorUserId: userId });
    expect(entry.outcome).toBe('success');
    expect(entry.targetId).toBeUndefined();
    expect(entry.metadata).toEqual({ state: 'open', paged: false, returned: 2 });
    const whole = JSON.stringify(await AuditLogModel.find().lean());
    expect(whole).not.toContain('secret.sender@example.com');
    expect(whole).not.toContain('טקסט של פנייה');
  });

  it('answers nothing when the look cannot be written down', async () => {
    const { cookie } = await registerAdmin();
    await seedMessage({ message: 'פנייה שלא צריכה להגיע בלי תיעוד' });
    const original = AuditLogModel.create.bind(AuditLogModel);
    const refuseAdminLooks = vi
      .spyOn(AuditLogModel, 'create')
      .mockImplementation(((doc: { action?: string }) =>
        doc.action?.startsWith('admin.') === true
          ? Promise.reject(new Error('the log is down'))
          : original(doc as never)) as never);
    try {
      const res = await inbox(cookie);
      expect(res.status).toBe(500);
      expect(res.body.messages).toBeUndefined();
    } finally {
      refuseAdminLooks.mockRestore();
    }
  });

  it('does not record a look that was refused', async () => {
    await registerUser('plain@example.com');
    await request(app).get('/api/admin/messages');
    const { cookie } = await registerUser('plain2@example.com');
    await inbox(cookie);
    await inbox(cookie, '?state=nonsense');
    expect(await AuditLogModel.countDocuments({ action: 'admin.messages_list' })).toBe(0);
  });
});

describe('what never reaches the operator', () => {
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

  it('has a pinned set of keys: who handled it, the sender’s password hash and secrets are not among them', async () => {
    const { cookie } = await registerAdmin();
    const { userId } = await registerUser('writer@example.com');
    await UserModel.updateOne(
      { _id: userId },
      {
        $set: {
          passwordHash: '$argon2id$HASH-SHOULD-NOT-LEAK',
          displayName: 'NAME-SHOULD-NOT-LEAK',
        },
      },
    );
    await seedMessage({
      email: undefined,
      userId,
      state: 'handled',
      handledAt: at(1),
      handledBy: new Types.ObjectId(),
    });
    await seedMessage({ message: 'ממבקר בתיבה הזאת' }, 1_000);

    const res = await inbox(cookie, '?state=handled');
    const open = await inbox(cookie);
    const text = JSON.stringify([res.body, open.body]);
    expect(text).not.toContain('HASH-SHOULD-NOT-LEAK');
    expect(text).not.toContain('NAME-SHOULD-NOT-LEAK');
    expect([...keysOf(res.body)].sort()).toEqual(
      [
        'at',
        'email',
        'emailVerified',
        'from',
        'handledAt',
        'id',
        'kind',
        'lastAt',
        'lastReplyBy',
        'message',
        'messages',
        'nextCursor',
        'reopenedAt',
        'state',
        'topic',
        'userId',
      ].sort(),
    );
    expect(keysOf(open.body).has('handledBy')).toBe(false);
  });

  it('reads only these fields from the database - a new one is a decision, not an accident', () => {
    expect(MESSAGE_PROJECTION.split(' ').sort()).toEqual(
      [
        'activityAt',
        'createdAt',
        'email',
        'handledAt',
        'lastReplyBy',
        'message',
        'reopenedAt',
        'state',
        'topic',
        'userId',
      ].sort(),
    );
    expect(SENDER_PROJECTION).toBe('email emailVerified');
  });

  it('reads of an account only what the personal-data map lets a person have back', () => {
    const rule = PERSONAL_DATA_MAP['User'];
    expect(rule?.kind).toBe('person');
    if (rule?.kind !== 'person') return;
    for (const field of SENDER_PROJECTION.split(' ')) {
      expect(rule.fields[field], `${field} is not in the map`).toEqual({ export: true });
    }
  });
});

describe('every way to ask is an index walk, in the order of the inbox', () => {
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

  it('is served by the inbox index and never sorts the rows itself', async () => {
    await ContactMessageModel.insertMany(
      Array.from({ length: 300 }, (_, index) => ({
        email: `v${String(index)}@example.com`,
        topic: 'other',
        message: `הודעה מספר ${String(index)} בתיבה הזאת`,
        state: index % 3 === 0 ? 'handled' : 'open',
        createdAt: at(index * 1_000),
        activityAt: at(index * 1_000),
      })),
    );
    const cursor = `${String(at(200_000).getTime())}_${new Types.ObjectId().toString()}`;
    for (const params of [{}, { state: 'handled' }, { cursor }, { state: 'handled', cursor }]) {
      const query = listMessagesQuerySchema.parse(params);
      const explained: unknown = await pageOf(query).explain('queryPlanner');
      const { stages, indexes } = planOf(
        (explained as { queryPlanner: { winningPlan: unknown } }).queryPlanner.winningPlan,
      );
      const label = JSON.stringify(params);
      expect(stages.has('IXSCAN'), `an index walk for ${label}`).toBe(true);
      expect(stages.has('COLLSCAN'), `no scan for ${label}`).toBe(false);
      expect(stages.has('SORT'), `no sort in memory for ${label}`).toBe(false);
      expect(indexes, label).toEqual(new Set(['state_1_activityAt_-1__id_-1']));
    }
  });
});
