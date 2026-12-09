import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { CONTACT_TOPICS, CONTACT_VISITOR_MESSAGE_DAYS } from '@app/shared';
import { createApp } from '../../app.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  ACCEPTED_LEGAL,
  createTestEnv,
  createTestLogger,
  useMemoryMongo,
  waitForAuditEntry,
} from '../../test/helpers.js';
import { seedUser } from '../../test/engine-fixtures.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { MailOutboxModel } from '../mail-outbox/outbox.model.js';
import { UserModel } from '../users/user.model.js';
import { ContactMessageModel, VISITOR_MESSAGE_TTL_SECONDS } from './contact-message.model.js';
import { MAX_MESSAGES_PER_DAY } from './contact.service.js';

useMemoryMongo();

const env = createTestEnv();
const mailer = createMemoryMailer();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  mailer,
});

const PASSWORD = 'correct horse battery staple';
const MESSAGE = 'לא קיבלתי את המייל לאימות הכתובת, גם אחרי כמה דקות';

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
  return { cookie: cookieHeader(res), userId: res.body.user.id as string };
};

const asVisitor = (body: unknown) =>
  request(app)
    .post('/api/contact')
    .send(body as object);
const asAccount = (cookie: string, body: unknown) =>
  request(app)
    .post('/api/contact/me')
    .set('Cookie', cookie)
    .send(body as object);

describe('POST /api/contact - a visitor', () => {
  it('stores the message with the address as typed (lower case, trimmed) and answers `sent`', async () => {
    const res = await asVisitor({
      email: '  Someone@Example.COM ',
      topic: 'account',
      message: `  ${MESSAGE}  `,
    });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ sent: true });

    const rows = await ContactMessageModel.find().lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      email: 'someone@example.com',
      topic: 'account',
      message: MESSAGE,
      state: 'open',
    });
    expect(rows[0]?.userId).toBeUndefined();
    expect(rows[0]?.handledAt).toBeUndefined();
  });

  it('accepts every topic on the list', async () => {
    for (const topic of CONTACT_TOPICS) {
      // One address per topic: the daily limit is per address.
      const res = await asVisitor({ email: `${topic}@example.com`, topic, message: MESSAGE });
      expect(res.status, topic).toBe(201);
    }
    expect(await ContactMessageModel.countDocuments()).toBe(CONTACT_TOPICS.length);
  });

  it('keeps line breaks in the message', async () => {
    await asVisitor({
      email: 'a@example.com',
      topic: 'other',
      message: 'שורה ראשונה של ההודעה\nשורה שנייה של ההודעה',
    });
    expect((await ContactMessageModel.findOne())?.message).toBe(
      'שורה ראשונה של ההודעה\nשורה שנייה של ההודעה',
    );
  });

  it('answers the same whether or not an account has that address, and looks nothing up', async () => {
    await registerUser('known@example.com');
    const known = await asVisitor({
      email: 'known@example.com',
      topic: 'account',
      message: MESSAGE,
    });
    const unknown = await asVisitor({
      email: 'nobody@example.com',
      topic: 'account',
      message: MESSAGE,
    });
    expect(known.status).toBe(unknown.status);
    expect(known.body).toEqual(unknown.body);
    // The row of the visitor with a known address is still a visitor's: it names no account.
    const row = await ContactMessageModel.findOne({ email: 'known@example.com' }).lean();
    expect(row?.userId).toBeUndefined();
  });

  it('refuses what is not valid, stores nothing, and says why in a validation error', async () => {
    const valid = { email: 'a@example.com', topic: 'bots', message: MESSAGE };
    const bad: [string, unknown][] = [
      ['no body', {}],
      ['no email', { topic: 'bots', message: MESSAGE }],
      ['no topic', { email: 'a@example.com', message: MESSAGE }],
      ['no message', { email: 'a@example.com', topic: 'bots' }],
      ['an address that is not one', { ...valid, email: 'not-an-address' }],
      ['an address over 254 characters', { ...valid, email: `${'a'.repeat(250)}@example.com` }],
      ['a topic that is not listed', { ...valid, topic: 'billing' }],
      ['a topic in the wrong case', { ...valid, topic: 'Account' }],
      ['a message that is too short', { ...valid, message: 'קצר' }],
      ['a message of spaces', { ...valid, message: ' '.repeat(40) }],
      ['a message over 2000 characters', { ...valid, message: 'א'.repeat(2001) }],
      ['a control character', { ...valid, message: `${MESSAGE}\u0000` }],
      ['a message that is not a string', { ...valid, message: 1234567890123 }],
      ['an operator object as the message', { ...valid, message: { $ne: 'x' } }],
      ['an operator object as the address', { ...valid, email: { $ne: 'x' } }],
      ['a field that is not on the form', { ...valid, userId: '665f1f77bcf86cd799439011' }],
      ['a state set by the sender', { ...valid, state: 'handled' }],
    ];
    for (const [label, body] of bad) {
      const res = await asVisitor(body);
      expect(res.status, label).toBe(400);
      expect(res.body.error.code, label).toBe('VALIDATION_ERROR');
    }
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('refuses a body that is not JSON', async () => {
    const res = await request(app)
      .post('/api/contact')
      .type('form')
      .send('email=a@example.com&topic=bots&message=' + encodeURIComponent(MESSAGE));
    expect(res.status).toBe(415);
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('refuses a message that holds something shaped like a key, and does not store it', async () => {
    const key = 'vmPUZE6mv9SD5VNHk4HlWFsOr6aKE2zvsw0MuIgwCIPy6utIco14y7Ju91duEh8A';
    const res = await asVisitor({
      email: 'a@example.com',
      topic: 'exchange',
      message: `הנה המפתח שלי כדי שתבדקו: ${key}`,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CONTACT_LOOKS_LIKE_SECRET');
    expect(JSON.stringify(res.body)).not.toContain(key);
    expect(await ContactMessageModel.countDocuments()).toBe(0);
    // And it is not written in the log either.
    expect(JSON.stringify(await AuditLogModel.find().lean())).not.toContain(key);
  });

  it('records that a message was sent - the topic and the kind of sender, never the text or the address', async () => {
    await asVisitor({ email: 'private@example.com', topic: 'privacy', message: MESSAGE });
    const entry = await waitForAuditEntry({ action: 'contact.message_sent' });
    expect(entry.actorUserId).toBeUndefined();
    expect(entry.outcome).toBe('success');
    expect(entry.metadata).toEqual({ topic: 'privacy', from: 'visitor' });
    const whole = JSON.stringify(await AuditLogModel.find().lean());
    expect(whole).not.toContain('private@example.com');
    expect(whole).not.toContain(MESSAGE);
  });

  describe('no cap on the address a visitor types', () => {
    const send = (email: string) => asVisitor({ email, topic: 'other', message: MESSAGE });

    it('does not count the address: it proves nothing, so a stranger cannot use up somebody else’s way to write', async () => {
      // Five from "someone else" with the victim's address, then the victim's own: all in.
      for (let i = 0; i < MAX_MESSAGES_PER_DAY + 3; i += 1) {
        expect((await send('victim@example.com')).status, String(i)).toBe(201);
      }
      expect(await ContactMessageModel.countDocuments()).toBe(MAX_MESSAGES_PER_DAY + 3);
    });

    it('is held by the limit per IP on the route, which the test environment switches off', async () => {
      // The limiter is the control for a visitor (`contact.routes.ts`); it is keyed by IP and off under test.
      const source = readFileSync(join(__dirname, 'contact.routes.ts'), 'utf-8');
      expect(source).toMatch(/'\/',\s*limiter\(env, \d+, \d+\)/);
      expect(source).toMatch(/'\/me',\s*requireAuth,\s*limiter\(env, \d+, \d+\)/);
    });
  });
});

describe('POST /api/contact/me - a signed-in account', () => {
  it('needs a session', async () => {
    const res = await request(app)
      .post('/api/contact/me')
      .send({ topic: 'bots', message: MESSAGE });
    expect(res.status).toBe(401);
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('stores the message under the account - and no address, which is read from the account', async () => {
    const { cookie, userId } = await registerUser();
    const res = await asAccount(cookie, { topic: 'bots', message: MESSAGE });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ sent: true });

    const rows = await ContactMessageModel.find().lean();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId?.toString()).toBe(userId);
    expect(rows[0]?.email).toBeUndefined();
    expect(rows[0]).toMatchObject({ topic: 'bots', message: MESSAGE, state: 'open' });
  });

  it('is open to an account that never verified its address - it is the one that most needs to write', async () => {
    const { cookie, userId } = await registerUser();
    expect((await UserModel.findById(userId))?.emailVerified).toBe(false);
    expect((await asAccount(cookie, { topic: 'account', message: MESSAGE })).status).toBe(201);
  });

  it('is open to an account that has not accepted the current documents', async () => {
    const { cookie, userId } = await registerUser();
    await UserModel.updateOne({ _id: userId }, { $unset: { termsVersion: 1, privacyVersion: 1 } });
    expect((await asAccount(cookie, { topic: 'account', message: MESSAGE })).status).toBe(201);
  });

  it('is closed to a suspended account (it can still write as a visitor)', async () => {
    const { cookie, userId } = await registerUser();
    await UserModel.updateOne({ _id: userId }, { $set: { status: 'suspended' } });
    expect((await asAccount(cookie, { topic: 'account', message: MESSAGE })).status).toBe(403);
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('takes no address, no account id and no state from the body', async () => {
    const { cookie } = await registerUser();
    for (const extra of [
      { email: 'elsewhere@example.com' },
      { userId: '665f1f77bcf86cd799439011' },
      { state: 'handled' },
    ]) {
      const res = await asAccount(cookie, { topic: 'bots', message: MESSAGE, ...extra });
      expect(res.status, JSON.stringify(extra)).toBe(400);
    }
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('refuses a key, the same as for a visitor', async () => {
    const { cookie } = await registerUser();
    const res = await asAccount(cookie, {
      topic: 'exchange',
      message: `המפתח: ${'aB3dE6gH9jK2mN5pQ8sT1vW4yZ7cF0hL'}`,
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CONTACT_LOOKS_LIKE_SECRET');
  });

  it('records the message under the account, with the topic only', async () => {
    const { cookie, userId } = await registerUser();
    await asAccount(cookie, { topic: 'exchange', message: MESSAGE });
    const entry = await waitForAuditEntry({ action: 'contact.message_sent', actorUserId: userId });
    expect(entry.metadata).toEqual({ topic: 'exchange', from: 'account' });
    expect(JSON.stringify(entry.toObject())).not.toContain(MESSAGE);
  });

  it('holds the limit per day per account, and lets it write again once a day has passed', async () => {
    const { cookie } = await registerUser();
    for (let i = 0; i < MAX_MESSAGES_PER_DAY; i += 1) {
      expect((await asAccount(cookie, { topic: 'other', message: MESSAGE })).status).toBe(201);
    }
    expect((await asAccount(cookie, { topic: 'other', message: MESSAGE })).status).toBe(429);
    // A different account is not held back by it.
    const other = await registerUser('other@example.com');
    expect((await asAccount(other.cookie, { topic: 'other', message: MESSAGE })).status).toBe(201);
    // `createdAt` is immutable to Mongoose: the driver's own write moves the rows back.
    await ContactMessageModel.collection.updateMany(
      {},
      { $set: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) } },
    );
    expect((await asAccount(cookie, { topic: 'other', message: MESSAGE })).status).toBe(201);
  });

  it('takes the row back out when the account was closed while the message was being written', async () => {
    const { cookie, userId } = await registerUser();
    const original = ContactMessageModel.create.bind(ContactMessageModel);
    // The account is deleted between the write and the owner check: the deletion's sweep has already run.
    const raceWithDeletion = vi.spyOn(ContactMessageModel, 'create').mockImplementation((async (
      ...args: unknown[]
    ) => {
      const created = await (original as (...a: unknown[]) => Promise<unknown>)(...args);
      await UserModel.deleteOne({ _id: userId });
      return created;
    }) as never);
    try {
      const res = await asAccount(cookie, { topic: 'account', message: MESSAGE });
      expect(res.status).toBe(401);
    } finally {
      raceWithDeletion.mockRestore();
    }
    expect(await ContactMessageModel.countDocuments()).toBe(0);
    // And nothing was recorded as sent - for THIS account: an earlier test's best-effort entry may still be landing.
    expect(
      await AuditLogModel.countDocuments({ action: 'contact.message_sent', actorUserId: userId }),
    ).toBe(0);
  });
});

describe('the stored message', () => {
  it('is from an account or from a visitor - exactly one', async () => {
    const base = { topic: 'other' as const, message: MESSAGE };
    await expect(ContactMessageModel.create(base)).rejects.toThrow(/exactly one/);
    await expect(
      ContactMessageModel.create({
        ...base,
        email: 'a@example.com',
        userId: '665f1f77bcf86cd799439011',
      }),
    ).rejects.toThrow(/exactly one/);
    await expect(
      ContactMessageModel.create({ ...base, email: 'a@example.com' }),
    ).resolves.toBeDefined();
  });

  it('cannot hold more than the form allows, whoever wrote it', async () => {
    await expect(
      ContactMessageModel.create({
        email: 'a@example.com',
        topic: 'other' as const,
        message: 'א'.repeat(2001),
      }),
    ).rejects.toThrow();
    await expect(
      ContactMessageModel.create({
        email: 'a@example.com',
        topic: 'sales' as never,
        message: MESSAGE,
      }),
    ).rejects.toThrow();
  });

  it('expires when it is a visitor’s - and only then', async () => {
    const indexes = await ContactMessageModel.collection.indexes();
    const ttl = indexes.filter((index) => index.expireAfterSeconds !== undefined);
    expect(ttl).toHaveLength(1);
    expect(ttl[0]?.expireAfterSeconds).toBe(VISITOR_MESSAGE_TTL_SECONDS);
    // The days the form and the privacy policy tell the visitor are the days the database keeps the row.
    expect(ttl[0]?.expireAfterSeconds).toBe(CONTACT_VISITOR_MESSAGE_DAYS * 86_400);
    expect(ttl[0]?.partialFilterExpression).toEqual({ email: { $exists: true } });
  });
});

describe('the admins are told that a message waits', () => {
  const admin = () => seedUser({ role: 'admin', emailVerified: true });
  const rows = () => MailOutboxModel.find({ kind: 'contact_waiting' }).lean();

  it('a visitor’s message queues one mail for each admin, and the row holds no word of the message or the address', async () => {
    const boss = await admin();
    const second = await admin();
    await seedUser({ role: 'user', emailVerified: true });

    const res = await asVisitor({
      email: 'someone@example.com',
      topic: 'account',
      message: MESSAGE,
    });

    expect(res.status).toBe(201);
    const queued = await rows();
    expect(queued.map((row) => String(row.userId)).sort()).toEqual(
      [String(boss._id), String(second._id)].sort(),
    );
    const raw = JSON.stringify(await MailOutboxModel.collection.find({}).toArray());
    expect(raw).not.toContain('someone@example.com');
    expect(raw).not.toContain(MESSAGE);
  });

  it('an account’s message queues it too; with no admin, nothing is queued and the message is still stored', async () => {
    const { cookie } = await registerUser('with-no-admin@example.com');

    const res = await asAccount(cookie, { topic: 'bots', message: MESSAGE });

    expect(res.status).toBe(201);
    expect(await ContactMessageModel.countDocuments({})).toBe(1);
    expect(await rows()).toHaveLength(0);

    const boss = await admin();
    const another = await registerUser('another@example.com');
    await asAccount(another.cookie, { topic: 'bots', message: MESSAGE });
    expect((await rows()).map((row) => String(row.userId))).toEqual([String(boss._id)]);
  });

  it('a message that is refused queues nothing: a text shaped like a key', async () => {
    await admin();

    const res = await asVisitor({
      email: 'someone@example.com',
      topic: 'account',
      message: `המפתח שלי ${'a1'.repeat(32)}`,
    });

    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await ContactMessageModel.countDocuments({})).toBe(0);
    expect(await rows()).toHaveLength(0);
  });

  it('a second message in the same hour adds no second mail to the same admin', async () => {
    await admin();

    await asVisitor({ email: 'one@example.com', topic: 'account', message: MESSAGE });
    await asVisitor({ email: 'two@example.com', topic: 'bots', message: MESSAGE });

    expect(await ContactMessageModel.countDocuments({})).toBe(2);
    expect(await rows()).toHaveLength(1);
  });
});
