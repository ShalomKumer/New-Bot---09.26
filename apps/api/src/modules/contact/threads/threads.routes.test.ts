import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../app.js';
import { createMemoryMailer } from '../../../platform/mail/mailer.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../../test/helpers.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import { UserModel } from '../../users/user.model.js';
import { ContactMessageModel } from '../contact-message.model.js';
import { ContactReplyModel } from '../contact-reply.model.js';
import { MAX_REPLIES_PER_DAY } from './person-reply.js';
import { THREADS_PAGE_SIZE } from './threads.schemas.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  mailer: createMemoryMailer(),
});

const PASSWORD = 'correct horse battery staple';
const BASE = '/api/contact/me/threads';
const KEY = 'aB3dE5gH7jK9mN1pQ3sT5vX7zA9cE1gI3kM5oQ7sU9wY1';

/** Things that must never reach the person, seeded so a test can look for them in the raw answer. */
const LEAK = {
  operatorId: new Types.ObjectId(),
  handler: new Types.ObjectId(),
  strangerText: 'LEAK-A-STRANGERS-CONVERSATION',
  visitorText: 'LEAK-A-VISITOR-WITH-THE-SAME-ADDRESS',
};

const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

/** A signed-in account the way registering leaves one: NOT verified, the documents accepted. */
const registerUser = async (email = 'person@example.com') => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Someone', legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  return { cookie: cookieHeader(res), userId: new Types.ObjectId(res.body.user.id as string) };
};

const at = (iso: string): Date => new Date(iso);

/** A conversation written straight to the database: the first message, and its replies in order. */
const seedThread = async (
  userId: Types.ObjectId,
  {
    text = 'הבוט שלי לא נפתח אחרי שהחלפתי מפתח',
    written = '2026-11-01T08:00:00.000Z',
    replies = [] as readonly { author: 'person' | 'support'; text: string; at: string }[],
    state = 'open' as 'open' | 'handled',
    readAt = undefined as string | undefined,
  } = {},
) => {
  const last = replies.at(-1);
  const message = await ContactMessageModel.create({
    userId,
    topic: 'bots',
    message: text,
    state,
    activityAt: at(last?.at ?? written),
    ...(last === undefined ? {} : { lastReplyBy: last.author }),
    ...(readAt === undefined ? {} : { readAt: at(readAt) }),
    ...(state === 'handled' ? { handledAt: at(written), handledBy: LEAK.handler } : {}),
  });
  // The driver: `createdAt` is set by the clock otherwise.
  await ContactMessageModel.collection.updateOne(
    { _id: message._id },
    { $set: { createdAt: at(written) } },
  );
  for (const reply of replies) {
    const row = await ContactReplyModel.create({
      messageId: message._id,
      userId,
      author: reply.author,
      text: reply.text,
      ...(reply.author === 'support' ? { operatorId: LEAK.operatorId } : {}),
    });
    await ContactReplyModel.collection.updateOne(
      { _id: row._id },
      { $set: { createdAt: at(reply.at) } },
    );
  }
  return message._id.toString();
};

const get = (cookie: string, path = '') => request(app).get(`${BASE}${path}`).set('Cookie', cookie);
const post = (cookie: string, path: string, body: unknown) =>
  request(app)
    .post(`${BASE}${path}`)
    .set('Cookie', cookie)
    .send(body as object);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the person’s conversations need a session', () => {
  it('answers 401 on every route without one, and writes nothing', async () => {
    const id = new Types.ObjectId().toString();
    for (const res of [
      await request(app).get(BASE),
      await request(app).get(`${BASE}/new-count`),
      await request(app).get(`${BASE}/${id}`),
      await request(app).post(`${BASE}/${id}/replies`).send({ text: 'תודה' }),
      await request(app).post(`${BASE}/${id}/read`).send({}),
    ]) {
      expect(res.status).toBe(401);
    }
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });

  it('is closed to a suspended account', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    await UserModel.updateOne({ _id: userId }, { $set: { status: 'suspended' } });
    expect((await get(cookie)).status).toBe(403);
    expect((await post(cookie, `/${id}/replies`, { text: 'תודה' })).status).toBe(403);
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });

  it('is open to an account that never verified its address, and to one with the documents of an older version', async () => {
    const { cookie, userId } = await registerUser();
    expect((await UserModel.findById(userId))?.emailVerified).toBe(false);
    // The privacy policy moved on: the account has not accepted the version in force.
    await UserModel.updateOne({ _id: userId }, { $set: { privacyVersion: '2020-01-01' } });
    const id = await seedThread(userId, {
      replies: [
        { author: 'support', text: 'בדקנו, נסו שוב עכשיו', at: '2026-11-02T08:00:00.000Z' },
      ],
    });

    expect((await get(cookie)).status).toBe(200);
    expect((await get(cookie, `/${id}`)).status).toBe(200);
    expect((await post(cookie, `/${id}/read`, { lastAt: '2026-11-02T08:00:00.000Z' })).status).toBe(
      200,
    );
    expect((await post(cookie, `/${id}/replies`, { text: 'עובד, תודה' })).status).toBe(201);
  });
});

describe('GET /api/contact/me/threads - the list', () => {
  it('holds the person’s own conversations, the latest message first, each with its last message in full', async () => {
    const { cookie, userId } = await registerUser();
    const stranger = await registerUser('stranger@example.com');
    const older = await seedThread(userId, {
      text: 'שאלה ראשונה',
      written: '2026-11-01T08:00:00.000Z',
      replies: [
        { author: 'person', text: 'עוד פרט', at: '2026-11-01T09:00:00.000Z' },
        { author: 'support', text: 'התשובה המלאה של התמיכה', at: '2026-11-05T09:00:00.000Z' },
      ],
    });
    const newer = await seedThread(userId, {
      text: 'שאלה שנייה, בלי תשובה',
      written: '2026-11-03T08:00:00.000Z',
    });
    await seedThread(stranger.userId, { text: LEAK.strangerText });
    // A visitor who typed this person's address: not their conversation.
    await ContactMessageModel.create({
      email: 'person@example.com',
      topic: 'account',
      message: LEAK.visitorText,
    });

    const res = await get(cookie);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    // The one answered on the 5th comes before the one written on the 3rd.
    expect(res.body.threads.map((t: { id: string }) => t.id)).toEqual([older, newer]);
    expect(res.body.threads[0]).toEqual({
      id: older,
      topic: 'bots',
      at: '2026-11-01T08:00:00.000Z',
      lastAt: '2026-11-05T09:00:00.000Z',
      lastBy: 'support',
      last: 'התשובה המלאה של התמיכה',
      state: 'open',
      newToPerson: true,
    });
    expect(res.body.threads[1]).toMatchObject({
      lastBy: 'person',
      last: 'שאלה שנייה, בלי תשובה',
      newToPerson: false,
    });
    expect(res.body.nextCursor).toBeNull();
    expect(res.text).not.toContain(LEAK.strangerText);
    expect(res.text).not.toContain(LEAK.visitorText);
  });

  it('names nobody of the support: no operator, no handler, no address in the answer', async () => {
    const { cookie, userId } = await registerUser();
    await seedThread(userId, {
      state: 'handled',
      replies: [{ author: 'support', text: 'טופל', at: '2026-11-02T08:00:00.000Z' }],
    });
    const res = await get(cookie);
    expect(Object.keys(res.body)).toEqual(['threads', 'nextCursor']);
    expect(Object.keys(res.body.threads[0]).sort()).toEqual(
      ['at', 'id', 'last', 'lastAt', 'lastBy', 'newToPerson', 'state', 'topic'].sort(),
    );
    expect(res.text).not.toContain(LEAK.operatorId.toHexString());
    expect(res.text).not.toContain(LEAK.handler.toHexString());
    expect(res.text).not.toContain('person@example.com');
  });

  it('is paged by the time of the last message, and the next page starts after the last row', async () => {
    const { cookie, userId } = await registerUser();
    const base = Date.parse('2026-10-01T00:00:00.000Z');
    await ContactMessageModel.insertMany(
      Array.from({ length: THREADS_PAGE_SIZE + 3 }, (_, index) => ({
        userId,
        topic: 'other',
        message: `פנייה מספר ${String(index)} של האדם`,
        createdAt: new Date(base),
        activityAt: new Date(base + index * 1_000),
      })),
    );

    const first = await get(cookie);
    expect(first.body.threads).toHaveLength(THREADS_PAGE_SIZE);
    expect(first.body.nextCursor).toMatch(/^\d+_[0-9a-f]{24}$/);
    const second = await get(cookie, `?cursor=${String(first.body.nextCursor)}`);
    expect(second.body.threads).toHaveLength(3);
    expect(second.body.nextCursor).toBeNull();
    const seen = [...first.body.threads, ...second.body.threads].map((t: { id: string }) => t.id);
    expect(new Set(seen).size).toBe(THREADS_PAGE_SIZE + 3);
  });

  it('refuses a cursor that is not one, another parameter, and an operator object', async () => {
    const { cookie } = await registerUser();
    for (const query of ['?cursor=x', '?cursor[$gt]=1', '?state=open', '?cursor=1_2&cursor=3_4']) {
      expect((await get(cookie, query)).status, query).toBe(400);
    }
  });
});

describe('GET /api/contact/me/threads/:id - one conversation', () => {
  it('is the whole conversation in the order it was written, each message with its writer in words', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId, {
      text: 'ההודעה הראשונה',
      written: '2026-11-01T08:00:00.000Z',
      replies: [
        { author: 'support', text: 'שאלה של התמיכה', at: '2026-11-01T10:00:00.000Z' },
        { author: 'person', text: 'התשובה שלי', at: '2026-11-01T11:00:00.000Z' },
      ],
    });

    const res = await get(cookie, `/${id}`);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      id,
      topic: 'bots',
      at: '2026-11-01T08:00:00.000Z',
      lastAt: '2026-11-01T11:00:00.000Z',
      state: 'open',
      newToPerson: false,
      messages: [
        { by: 'person', text: 'ההודעה הראשונה', at: '2026-11-01T08:00:00.000Z' },
        { by: 'support', text: 'שאלה של התמיכה', at: '2026-11-01T10:00:00.000Z' },
        { by: 'person', text: 'התשובה שלי', at: '2026-11-01T11:00:00.000Z' },
      ],
    });
    expect(res.text).not.toContain(LEAK.operatorId.toHexString());
  });

  it('answers another account’s conversation exactly like one that does not exist, or an id that is not one', async () => {
    const { cookie } = await registerUser();
    const stranger = await registerUser('stranger@example.com');
    const theirs = await seedThread(stranger.userId, { text: LEAK.strangerText });

    const answers = [
      await get(cookie, `/${theirs}`),
      await get(cookie, `/${new Types.ObjectId().toString()}`),
      await get(cookie, '/not-an-id'),
    ];
    for (const res of answers) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual(answers[1]!.body);
      expect(res.text).not.toContain(LEAK.strangerText);
    }
  });
});

describe('POST /api/contact/me/threads/:id/replies - the person writes', () => {
  it('adds the line to the conversation and makes it the last message, without a word in the log of what was written', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId, {
      replies: [{ author: 'support', text: 'איזה מפתח?', at: '2026-11-01T09:00:00.000Z' }],
    });

    const res = await post(cookie, `/${id}/replies`, { text: '  המפתח של חשבון המשנה  ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      message: { by: 'person', text: 'המפתח של חשבון המשנה', at: expect.any(String) },
      state: 'open',
      reopened: false,
    });

    const reply = await ContactReplyModel.findOne({ author: 'person' }).lean();
    expect(reply).toMatchObject({ userId, author: 'person', text: 'המפתח של חשבון המשנה' });
    expect(reply?.operatorId).toBeUndefined();
    const message = await ContactMessageModel.findById(id).lean();
    expect(message?.lastReplyBy).toBe('person');
    expect(message?.activityAt.toISOString()).toBe(reply?.createdAt.toISOString());

    const entry = await waitForAuditEntry({ action: 'contact.reply_sent' });
    expect(entry.actorUserId?.toString()).toBe(userId.toString());
    expect(entry.targetId).toBe(id);
    expect(JSON.stringify(entry.toObject())).not.toContain('המפתח של חשבון המשנה');
  });

  it('opens a handled conversation again, and the operator’s mark goes', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId, { state: 'handled' });

    const res = await post(cookie, `/${id}/replies`, { text: 'זה חזר לקרות' });
    expect(res.status).toBe(201);
    expect(res.body.reopened).toBe(true);

    const message = await ContactMessageModel.findById(id).lean();
    expect(message?.state).toBe('open');
    expect(message?.handledAt).toBeUndefined();
    expect(message?.handledBy).toBeUndefined();
    expect(message?.reopenedAt?.toISOString()).toBe(message?.activityAt.toISOString());
    const entry = await waitForAuditEntry({ action: 'contact.reply_sent' });
    expect(entry.metadata).toMatchObject({ reopened: true });
  });

  it('keeps the time a conversation was opened again when the person writes once more', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId, { state: 'handled' });
    await post(cookie, `/${id}/replies`, { text: 'זה חזר לקרות' });
    const reopenedAt = (await ContactMessageModel.findById(id).lean())?.reopenedAt?.toISOString();
    await new Promise((resolve) => setTimeout(resolve, 5));

    const res = await post(cookie, `/${id}/replies`, { text: 'ועוד פרט' });
    expect(res.body.reopened).toBe(false);
    const message = await ContactMessageModel.findById(id).lean();
    expect(message?.reopenedAt?.toISOString()).toBe(reopenedAt);
    expect(message?.activityAt.getTime()).toBeGreaterThan(message!.reopenedAt!.getTime());
  });

  it('leaves a later message as the last one when the two writes land in the reverse order', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    // The support's answer, written a moment after this reply, was applied first.
    const later = new Date(Date.now() + 60 * 60 * 1000);
    await ContactMessageModel.updateOne(
      { _id: id },
      { $set: { activityAt: later, lastReplyBy: 'support' } },
    );

    expect((await post(cookie, `/${id}/replies`, { text: 'שורה שנכתבה קודם' })).status).toBe(201);
    const message = await ContactMessageModel.findById(id).lean();
    expect(message?.activityAt.toISOString()).toBe(later.toISOString());
    expect(message?.lastReplyBy).toBe('support');
  });

  it('writes nothing into another account’s conversation, and says it is not there', async () => {
    const { cookie } = await registerUser();
    const stranger = await registerUser('stranger@example.com');
    const theirs = await seedThread(stranger.userId, { state: 'handled' });

    const res = await post(cookie, `/${theirs}/replies`, { text: 'שלום' });
    expect(res.status).toBe(404);
    expect(await ContactReplyModel.countDocuments()).toBe(0);
    expect((await ContactMessageModel.findById(theirs).lean())?.state).toBe('handled');
    expect((await post(cookie, '/not-an-id/replies', { text: 'שלום' })).status).toBe(404);
  });

  it('refuses a text shaped like a key - with the contact form’s code - and stores nothing', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    const res = await post(cookie, `/${id}/replies`, { text: `הנה המפתח ${KEY}` });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CONTACT_LOOKS_LIKE_SECRET');
    expect(JSON.stringify(res.body)).not.toContain(KEY);
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });

  it('refuses an empty text, one too long, one that is not text, and any other field', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    for (const body of [
      {},
      { text: '   ' },
      { text: 'א'.repeat(2001) },
      { text: 'שלום ‮ לכם' },
      { text: ['תודה'] },
      { text: 'תודה', author: 'support' },
      { text: 'תודה', userId: new Types.ObjectId().toString() },
    ]) {
      expect((await post(cookie, `/${id}/replies`, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });

  it('takes a reply of one word', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    expect((await post(cookie, `/${id}/replies`, { text: 'תודה' })).status).toBe(201);
  });

  it(`holds an account to ${String(MAX_REPLIES_PER_DAY)} replies a day - its own, not the support's - and a day later it may write again`, async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    const messageId = new Types.ObjectId(id);
    const now = Date.now();
    await ContactReplyModel.insertMany([
      ...Array.from({ length: MAX_REPLIES_PER_DAY }, (_, index) => ({
        messageId,
        userId,
        author: 'person',
        text: `שורה ${String(index)}`,
        createdAt: new Date(now - 60_000),
      })),
      // The support's answers are not the person's to count.
      { messageId, userId, author: 'support', text: 'תשובה', operatorId: LEAK.operatorId },
    ]);

    const refused = await post(cookie, `/${id}/replies`, { text: 'עוד אחת' });
    expect(refused.status).toBe(429);
    // Its own code: the box says "the limit of today", which the limit per IP must not make it say.
    expect(refused.body.error.code).toBe('CONTACT_DAILY_LIMIT');
    expect(await ContactReplyModel.countDocuments({ author: 'person' })).toBe(MAX_REPLIES_PER_DAY);

    // Yesterday's lines no longer count. (The driver: Mongoose keeps `createdAt` as it was.)
    await ContactReplyModel.collection.updateMany(
      { author: 'person' },
      { $set: { createdAt: new Date(now - 25 * 60 * 60 * 1000) } },
    );
    expect((await post(cookie, `/${id}/replies`, { text: 'עוד אחת' })).status).toBe(201);
  });

  it('takes the reply back when the account stopped being active in the meantime (its deletion started)', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    // The session was still good when the request came; the account was claimed for deletion during it.
    const original = UserModel.exists.bind(UserModel);
    vi.spyOn(UserModel, 'exists').mockImplementation(((filter: Record<string, unknown>) =>
      'status' in filter ? Promise.resolve(null) : original(filter)) as typeof UserModel.exists);
    const stored = vi.spyOn(ContactReplyModel, 'create');

    const res = await post(cookie, `/${id}/replies`, { text: 'שלום' });
    expect(res.status).toBe(401);
    // It was stored, and then taken back: the look comes after the write, not before it.
    expect(stored).toHaveBeenCalledTimes(1);
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });

  it('takes the reply back when the message went between the two writes', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    const original = ContactReplyModel.create.bind(ContactReplyModel);
    vi.spyOn(ContactReplyModel, 'create').mockImplementationOnce((async (doc: unknown) => {
      const created = await original(doc as never);
      await ContactMessageModel.deleteOne({ _id: id });
      return created;
    }) as never);

    const res = await post(cookie, `/${id}/replies`, { text: 'שלום' });
    expect(res.status).toBe(404);
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });
});

describe('reading a conversation, and the sign of new answers', () => {
  it('counts the conversations whose last message is the support’s and came after the person last opened them', async () => {
    const { cookie, userId } = await registerUser();
    const unread = await seedThread(userId, {
      replies: [{ author: 'support', text: 'תשובה חדשה', at: '2026-11-05T08:00:00.000Z' }],
    });
    await seedThread(userId, {
      replies: [{ author: 'support', text: 'נקראה', at: '2026-11-05T08:00:00.000Z' }],
      readAt: '2026-11-06T08:00:00.000Z',
    });
    await seedThread(userId, {
      replies: [
        { author: 'support', text: 'נקראה לפני שהגיעה עוד', at: '2026-11-07T08:00:00.000Z' },
      ],
      readAt: '2026-11-06T08:00:00.000Z',
    });
    await seedThread(userId, {
      replies: [{ author: 'person', text: 'השורה שלי', at: '2026-11-05T08:00:00.000Z' }],
    });

    const before = await get(cookie, '/new-count');
    expect(before.status).toBe(200);
    expect(before.headers['cache-control']).toBe('no-store');
    expect(before.body).toEqual({ count: 2 });

    expect(
      (await post(cookie, `/${unread}/read`, { lastAt: '2026-11-05T08:00:00.000Z' })).body,
    ).toEqual({ read: true });
    expect((await get(cookie, '/new-count')).body).toEqual({ count: 1 });
    expect((await get(cookie, `/${unread}`)).body.newToPerson).toBe(false);
  });

  it('marks nothing in another account’s conversation, and says it is not there', async () => {
    const { cookie } = await registerUser();
    const stranger = await registerUser('stranger@example.com');
    const theirs = await seedThread(stranger.userId, {
      replies: [{ author: 'support', text: 'תשובה', at: '2026-11-05T08:00:00.000Z' }],
    });

    expect(
      (await post(cookie, `/${theirs}/read`, { lastAt: '2026-11-05T08:00:00.000Z' })).status,
    ).toBe(404);
    expect((await ContactMessageModel.findById(theirs).lean())?.readAt).toBeUndefined();
    expect((await post(cookie, `/${theirs}/read`, { readAt: 'now' })).status).toBe(400);
  });

  it('marks read only what the page showed: an answer that came after it stays new', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId, {
      replies: [
        { author: 'support', text: 'התשובה שהדף הראה', at: '2026-11-05T08:00:00.000Z' },
        { author: 'support', text: 'תשובה שהגיעה אחרי שהדף צויר', at: '2026-11-05T09:00:00.000Z' },
      ],
    });

    expect((await post(cookie, `/${id}/read`, { lastAt: '2026-11-05T08:00:00.000Z' })).status).toBe(
      200,
    );
    expect((await get(cookie, '/new-count')).body).toEqual({ count: 1 });
    expect((await get(cookie, `/${id}`)).body.newToPerson).toBe(true);
  });

  it('never marks a time later than now, and never moves what was read back', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId, {
      replies: [{ author: 'support', text: 'תשובה', at: '2026-11-05T08:00:00.000Z' }],
    });

    await post(cookie, `/${id}/read`, { lastAt: '2999-01-01T00:00:00.000Z' });
    const capped = (await ContactMessageModel.findById(id).lean())?.readAt;
    expect(capped!.getTime()).toBeLessThanOrEqual(Date.now());

    await post(cookie, `/${id}/read`, { lastAt: '2026-11-05T08:00:00.000Z' });
    expect((await ContactMessageModel.findById(id).lean())?.readAt?.getTime()).toBe(
      capped!.getTime(),
    );
  });

  it('refuses a "read" that does not say what the page showed', async () => {
    const { cookie, userId } = await registerUser();
    const id = await seedThread(userId);
    for (const body of [{}, { lastAt: 'yesterday' }, { lastAt: 5 }]) {
      expect((await post(cookie, `/${id}/read`, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await ContactMessageModel.findById(id).lean())?.readAt).toBeUndefined();
  });

  it('does not count another account’s answers', async () => {
    const { cookie } = await registerUser();
    const stranger = await registerUser('stranger@example.com');
    await seedThread(stranger.userId, {
      replies: [{ author: 'support', text: 'תשובה', at: '2026-11-05T08:00:00.000Z' }],
    });
    expect((await get(cookie, '/new-count')).body).toEqual({ count: 0 });
    expect(await AuditLogModel.countDocuments({ action: 'contact.reply_sent' })).toBe(0);
  });
});
