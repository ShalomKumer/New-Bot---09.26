import { Types } from 'mongoose';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
} from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { ContactReplyModel } from '../contact/contact-reply.model.js';
import { UserModel } from '../users/user.model.js';

useMemoryMongo();

const env = createTestEnv();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  mailer: createMemoryMailer(),
});

const PASSWORD = 'correct horse battery staple';
const KEY = 'aB3dE5gH7jK9mN1pQ3sT5vX7zA9cE1gI3kM5oQ7sU9wY1';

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

/** A message of an account, with the replies given (the support's carry an operator), straight to the database. */
const seedThread = async (
  userId: string,
  {
    state = 'open' as 'open' | 'handled',
    replies = [] as readonly { author: 'person' | 'support'; text: string }[],
    operatorId = new Types.ObjectId(),
  } = {},
) => {
  const message = await ContactMessageModel.create({
    userId,
    topic: 'bots',
    message: 'הבוט נעצר אחרי שהחלפתי מפתח',
    state,
    ...(state === 'handled' ? { handledAt: new Date(), handledBy: operatorId } : {}),
  });
  for (const reply of replies) {
    await ContactReplyModel.create({
      messageId: message._id,
      userId,
      author: reply.author,
      text: reply.text,
      ...(reply.author === 'support' ? { operatorId } : {}),
    });
  }
  const last = replies.at(-1);
  if (last !== undefined) {
    await ContactMessageModel.updateOne(
      { _id: message._id },
      { $set: { lastReplyBy: last.author, activityAt: new Date() } },
    );
  }
  return message._id.toString();
};

const thread = (cookie: string, id: string) =>
  request(app).get(`/api/admin/messages/${id}`).set('Cookie', cookie);
const reply = (cookie: string, id: string, body: unknown) =>
  request(app)
    .post(`/api/admin/messages/${id}/replies`)
    .set('Cookie', cookie)
    .send(body as object);
const waiting = (cookie: string) =>
  request(app).get('/api/admin/messages/waiting').set('Cookie', cookie);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('who may open a conversation and answer it', () => {
  it('refuses a request with no session, a person who is not an admin, and an admin without two-factor', async () => {
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    const admin = await registerUser('no-2fa@example.com');
    await UserModel.updateOne({ _id: admin.userId }, { $set: { role: 'admin' } });

    for (const cookie of [undefined, person.cookie, admin.cookie]) {
      const withCookie = (r: request.Test) => (cookie === undefined ? r : r.set('Cookie', cookie));
      const answers = [
        await withCookie(request(app).get(`/api/admin/messages/${id}`)),
        await withCookie(request(app).get('/api/admin/messages/waiting')),
        await withCookie(
          request(app).post(`/api/admin/messages/${id}/replies`).send({ text: 'x' }),
        ),
      ];
      for (const res of answers) expect(res.status).toBe(cookie === undefined ? 401 : 403);
    }
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });
});

describe('GET /api/admin/messages/:id - one conversation', () => {
  it('is the message as the inbox shows it, then every reply in order - and never which operator answered', async () => {
    const { cookie, userId: adminId } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const operatorId = new Types.ObjectId();
    const id = await seedThread(person.userId, {
      operatorId,
      replies: [
        { author: 'support', text: 'איזה מפתח החלפתם?' },
        { author: 'person', text: 'של חשבון המשנה' },
      ],
    });

    const res = await thread(cookie, id);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toMatchObject({
      id,
      topic: 'bots',
      state: 'open',
      lastReplyBy: 'person',
      reopenedAt: null,
      from: { kind: 'account', userId: person.userId, email: 'person@example.com' },
    });
    expect(res.body.messages.map((m: { by: string; text: string }) => [m.by, m.text])).toEqual([
      ['person', 'הבוט נעצר אחרי שהחלפתי מפתח'],
      ['support', 'איזה מפתח החלפתם?'],
      ['person', 'של חשבון המשנה'],
    ]);
    expect(Object.keys(res.body).sort()).toEqual(
      [
        'at',
        'from',
        'handledAt',
        'id',
        'lastAt',
        'lastReplyBy',
        'message',
        'messages',
        'reopenedAt',
        'state',
        'topic',
      ].sort(),
    );
    for (const entry of res.body.messages)
      expect(Object.keys(entry).sort()).toEqual(['at', 'by', 'text']);
    expect(res.text).not.toContain(operatorId.toHexString());
    expect(res.text).not.toContain('readAt');

    const entry = await AuditLogModel.findOne({ action: 'admin.message_view' }).lean();
    expect(entry).toMatchObject({ targetType: 'contact_message', targetId: id });
    expect(entry?.actorUserId?.toString()).toBe(adminId);
  });

  it('gives a visitor’s message with no conversation but the message itself', async () => {
    const { cookie } = await registerAdmin();
    const visitor = await ContactMessageModel.create({
      email: 'visitor@example.com',
      topic: 'account',
      message: 'אין לי גישה לחשבון',
    });
    const res = await thread(cookie, visitor._id.toString());
    expect(res.status).toBe(200);
    expect(res.body.from).toEqual({ kind: 'visitor', email: 'visitor@example.com' });
    expect(res.body.messages).toHaveLength(1);
  });

  it('does not answer a look that cannot be recorded', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('the log is down'));

    // A look that fails to be recorded is a plain failure, by its code and never the database's text: the page says it could not load.
    const res = await thread(cookie, id);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(res.text).not.toContain('the log is down');
    expect(res.text).not.toContain('הבוט נעצר');
  });

  it('answers 404 for a message that is not there, and for an id that is not one', async () => {
    const { cookie } = await registerAdmin();
    expect((await thread(cookie, new Types.ObjectId().toString())).status).toBe(404);
    expect((await thread(cookie, 'not-an-id')).status).toBe(404);
  });
});

describe('POST /api/admin/messages/:id/replies - the support answers', () => {
  it('stores the answer under the person’s conversation, makes it the last message, and the person sees "the support"', async () => {
    const { cookie, userId: adminId } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);

    const res = await reply(cookie, id, { text: '  בדקנו, נסו להפעיל שוב  ' });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      message: { by: 'support', text: 'בדקנו, נסו להפעיל שוב', at: expect.any(String) },
      state: 'open',
    });

    const stored = await ContactReplyModel.findOne({ messageId: id }).lean();
    expect(stored?.author).toBe('support');
    expect(stored?.userId.toString()).toBe(person.userId);
    expect(stored?.operatorId?.toString()).toBe(adminId);
    const message = await ContactMessageModel.findById(id).lean();
    expect(message?.lastReplyBy).toBe('support');
    expect(message?.activityAt.toISOString()).toBe(stored?.createdAt.toISOString());

    const entry = await AuditLogModel.findOne({ action: 'admin.message_replied' }).lean();
    expect(entry).toMatchObject({ targetType: 'contact_message', targetId: id });
    expect(JSON.stringify(entry)).not.toContain('בדקנו');

    // The person's own window: the answer is new to them, and it is "the support" - no operator.
    const mine = await request(app)
      .get(`/api/contact/me/threads/${id}`)
      .set('Cookie', person.cookie);
    expect(mine.body.newToPerson).toBe(true);
    expect(mine.body.messages.at(-1)).toMatchObject({
      by: 'support',
      text: 'בדקנו, נסו להפעיל שוב',
    });
    expect(mine.text).not.toContain(adminId);
  });

  it('records the answer BEFORE it exists', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    let recordedFirst: boolean | null = null;
    const original = ContactReplyModel.create.bind(ContactReplyModel);
    vi.spyOn(ContactReplyModel, 'create').mockImplementationOnce((async (doc: unknown) => {
      recordedFirst =
        (await AuditLogModel.exists({ action: 'admin.message_replied', targetId: id })) !== null;
      return original(doc as never);
    }) as never);

    expect((await reply(cookie, id, { text: 'תשובה' })).status).toBe(201);
    expect(recordedFirst).toBe(true);
  });

  it('sends nothing when the answer cannot be recorded, and says so with its own code', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    const before = await ContactMessageModel.findById(id).lean();
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('the log is down'));

    const res = await reply(cookie, id, { text: 'תשובה שלא תישלח' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('REPLY_NOT_RECORDED');
    expect(res.text).not.toContain('the log is down');
    expect(await ContactReplyModel.countDocuments()).toBe(0);
    const after = await ContactMessageModel.findById(id).lean();
    expect(after?.activityAt.toISOString()).toBe(before?.activityAt.toISOString());
    expect(after?.lastReplyBy).toBeUndefined();
  });

  it('refuses a visitor’s message (it has no conversation) and a handled one, before anything is written', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const visitor = await ContactMessageModel.create({
      email: 'visitor@example.com',
      topic: 'account',
      message: 'אין לי גישה לחשבון',
    });
    const handled = await seedThread(person.userId, { state: 'handled' });

    const toVisitor = await reply(cookie, visitor._id.toString(), { text: 'תשובה' });
    expect(toVisitor.status).toBe(409);
    expect(toVisitor.body.error.code).toBe('CONTACT_NO_THREAD');
    const toHandled = await reply(cookie, handled, { text: 'תשובה' });
    expect(toHandled.status).toBe(409);
    expect(toHandled.body.error.code).toBe('CONTACT_THREAD_CLOSED');

    expect(await ContactReplyModel.countDocuments()).toBe(0);
    expect(await AuditLogModel.countDocuments({ action: 'admin.message_replied' })).toBe(0);
  });

  it('leaves a later message of the person as the last one when the two writes land in the reverse order', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    // The person's line, written a moment after this answer, was applied first.
    const later = new Date(Date.now() + 60 * 60 * 1000);
    await ContactMessageModel.updateOne(
      { _id: id },
      { $set: { activityAt: later, lastReplyBy: 'person' } },
    );

    expect((await reply(cookie, id, { text: 'תשובה שנכתבה קודם' })).status).toBe(201);
    const message = await ContactMessageModel.findById(id).lean();
    expect(message?.activityAt.toISOString()).toBe(later.toISOString());
    expect(message?.lastReplyBy).toBe('person');
    expect(await ContactReplyModel.countDocuments({ messageId: id })).toBe(1);
  });

  it('leaves no answer behind when the message was marked handled in the meantime', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    const original = ContactReplyModel.create.bind(ContactReplyModel);
    vi.spyOn(ContactReplyModel, 'create').mockImplementationOnce((async (doc: unknown) => {
      const created = await original(doc as never);
      // Another operator pressed "handled" between the check and the write.
      await ContactMessageModel.updateOne({ _id: id }, { $set: { state: 'handled' } });
      return created;
    }) as never);

    const res = await reply(cookie, id, { text: 'תשובה' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONTACT_THREAD_CLOSED');
    expect(await ContactReplyModel.countDocuments()).toBe(0);
    expect((await ContactMessageModel.findById(id).lean())?.lastReplyBy).toBeUndefined();
  });

  it('takes the answer back when the account is being deleted', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);
    await UserModel.updateOne({ _id: person.userId }, { $set: { status: 'closing' } });

    const res = await reply(cookie, id, { text: 'תשובה' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONTACT_NO_THREAD');
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });

  it('refuses a text shaped like a key - before it is recorded or stored - and any body but the text', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const id = await seedThread(person.userId);

    const key = await reply(cookie, id, { text: `המפתח הוא ${KEY}` });
    expect(key.status).toBe(400);
    expect(key.body.error.code).toBe('CONTACT_LOOKS_LIKE_SECRET');
    for (const body of [
      {},
      { text: '' },
      { text: 'א'.repeat(2001) },
      { text: 'x', operatorId: 'y' },
    ]) {
      expect((await reply(cookie, id, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await ContactReplyModel.countDocuments()).toBe(0);
    expect(await AuditLogModel.countDocuments({ action: 'admin.message_replied' })).toBe(0);
  });

  it('answers 404 for a message that is not there, and for an id that is not one', async () => {
    const { cookie } = await registerAdmin();
    expect((await reply(cookie, new Types.ObjectId().toString(), { text: 'x' })).status).toBe(404);
    expect((await reply(cookie, 'not-an-id', { text: 'x' })).status).toBe(404);
    expect(await ContactReplyModel.countDocuments()).toBe(0);
  });
});

describe('the inbox after the conversation', () => {
  it('brings a handled message that the person wrote into back to the top of the open ones', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    const old = await seedThread(person.userId, { state: 'handled' });
    await ContactMessageModel.updateOne(
      { _id: old },
      { $set: { activityAt: new Date('2026-01-01T00:00:00.000Z') } },
    );
    await seedThread(person.userId);

    const written = await request(app)
      .post(`/api/contact/me/threads/${old}/replies`)
      .set('Cookie', person.cookie)
      .send({ text: 'זה חזר לקרות' });
    expect(written.status).toBe(201);

    const inbox = await request(app).get('/api/admin/messages').set('Cookie', cookie);
    expect(inbox.body.messages[0]).toMatchObject({ id: old, state: 'open', lastReplyBy: 'person' });
    expect(inbox.body.messages[0].reopenedAt).toBe(inbox.body.messages[0].lastAt);
    expect(inbox.body.messages[0].handledAt).toBeNull();
  });

  it('counts the open messages that wait for the support, and records no look for the count', async () => {
    const { cookie } = await registerAdmin();
    const person = await registerUser('person@example.com');
    await seedThread(person.userId); // the first message, no answer yet
    await seedThread(person.userId, { replies: [{ author: 'person', text: 'עוד פרט' }] });
    await seedThread(person.userId, { replies: [{ author: 'support', text: 'תשובה' }] });
    await seedThread(person.userId, { state: 'handled' });
    await ContactMessageModel.create({
      email: 'v@example.com',
      topic: 'other',
      message: 'מבקר שכתב',
    });

    const res = await waiting(cookie);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ count: 3 });
    expect(await AuditLogModel.countDocuments({ action: /^admin\./ })).toBe(0);
  });
});
