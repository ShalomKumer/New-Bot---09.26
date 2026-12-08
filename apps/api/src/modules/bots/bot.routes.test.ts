import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import { createMemoryMailer } from '../../platform/mail/mailer.js';
import {
  connectionAccountFixture,
  createTestEnv,
  createTestLogger,
  enableTwoFactorFor,
  useMemoryMongo,
  ACCEPTED_LEGAL,
  waitForAuditCount,
} from '../../test/helpers.js';
import { drainOutbox } from '../../test/outbox.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { MailOutboxModel } from '../mail-outbox/outbox.model.js';
import { UserModel } from '../users/user.model.js';
import { BotModel } from './bot.model.js';
import { createFakeExchange } from '../../test/fake-exchange.js';

useMemoryMongo();

const env = createTestEnv();
const mailer = createMemoryMailer();
const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [createFakeExchange().adapter],
  mailer,
});

const PASSWORD = 'correct horse battery staple';

/** The `Cookie` header a browser would send back after this response. */
const cookieHeader = (res: request.Response): string => {
  const raw = res.headers['set-cookie'];
  const list: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  return list.map((c) => c.split(';')[0]!).join('; ');
};

/** Every product route requires a verified email, so registering for a test
 * marks the account verified directly in the DB - exactly like email
 * verification itself would, minus the token round-trip. */
const registerUser = async (email: string, displayName = 'Shalom') => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ email, password: PASSWORD, displayName, legal: ACCEPTED_LEGAL });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieHeader(res), userId };
};

/** A signed-in admin: registers a normal account, then promotes it in the DB
 * directly - exactly what the `admin:grant` script does, since nothing in the
 * product itself can create an admin. `requireAuth` reloads the user on every
 * request, so the existing session cookie picks up the new role immediately. */
const registerAdmin = async (email = 'admin@example.com') => {
  const { cookie, userId } = await registerUser(email, 'Admin');
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  // Admin routes want two-factor on (`requireRole`): the account is left the way the product leaves it.
  await enableTwoFactorFor(userId, env);
  return { cookie, userId };
};

const validBot = (overrides: Record<string, unknown> = {}) => ({
  key: 'btc-1d-strategy-1',
  name: 'BTC 1D · Strategy 1',
  symbol: 'BTCUSDT',
  timeframe: '1D',
  ...overrides,
});

const createBot = (cookie: string, overrides: Record<string, unknown> = {}) =>
  request(app).post('/api/admin/bots').set('Cookie', cookie).send(validBot(overrides));

const setStatus = (cookie: string, id: string, status: string) =>
  request(app).patch(`/api/admin/bots/${id}/status`).set('Cookie', cookie).send({ status });

const activate = (cookie: string, id: string) => setStatus(cookie, id, 'active');

describe('POST /api/admin/bots', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app).post('/api/admin/bots').send(validBot());
    expect(res.status).toBe(401);
  });

  it('refuses a signed-in user whose email is not verified', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'unverified@example.com',
      password: PASSWORD,
      displayName: 'Shalom',
      legal: ACCEPTED_LEGAL,
    });
    const res2 = await createBot(cookieHeader(res));
    expect(res2.status).toBe(403);
    expect(res2.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('refuses a signed-in user who is not an admin', async () => {
    const { cookie } = await registerUser('shalom@example.com');
    const res = await createBot(cookie);
    expect(res.status).toBe(403);
  });

  it('creates a draft bot and returns the webhook secret exactly once', async () => {
    const { cookie, userId } = await registerAdmin();

    const res = await createBot(cookie);

    expect(res.status).toBe(201);
    expect(res.body.bot).toMatchObject({
      key: 'btc-1d-strategy-1',
      name: 'BTC 1D · Strategy 1',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      status: 'draft',
      supportedExchanges: ['binance'],
    });
    expect(typeof res.body.webhookSecret).toBe('string');
    expect(res.body.webhookSecret.length).toBeGreaterThan(20);
    expect(res.body.bot.webhookSecretEncrypted).toBeUndefined();
    expect(res.body.bot.createdBy).toBeDefined();

    const stored = await BotModel.findById(res.body.bot.id).select('+webhookSecretEncrypted');
    expect(stored?.webhookSecretEncrypted?.ciphertext).toBeDefined();
    expect(JSON.stringify(stored?.webhookSecretEncrypted)).not.toContain(res.body.webhookSecret);

    // Audit writes are fire-and-forget: wait for this admin's entry to land.
    await waitForAuditCount({ action: 'bot.create', actorUserId: userId }, 1);
  });

  it('rejects a duplicate key', async () => {
    const { cookie } = await registerAdmin();
    expect((await createBot(cookie)).status).toBe(201);

    const res = await createBot(cookie, { name: 'A different name' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_KEY_TAKEN');
    expect(await BotModel.countDocuments({ key: 'btc-1d-strategy-1' })).toBe(1);
  });

  it('lets exactly one of two concurrent creates with the same key succeed', async () => {
    const { cookie } = await registerAdmin();

    const results = await Promise.all([createBot(cookie), createBot(cookie)]);
    const statuses = results.map((r) => r.status).sort();

    expect(statuses).toEqual([201, 409]);
    expect(await BotModel.countDocuments({ key: 'btc-1d-strategy-1' })).toBe(1);
  });

  it('rejects malformed input', async () => {
    const { cookie } = await registerAdmin();

    const bodies = [
      {},
      validBot({ key: 'BTC-1D' }), // uppercase not allowed
      validBot({ key: 'ab' }), // too short
      validBot({ symbol: 'BTC-USDT' }),
      validBot({ symbol: 'BT' }),
      validBot({ timeframe: 'daily' }),
      validBot({ timeframe: '0m' }),
      validBot({ name: 'x' }),
      validBot({ imageUrl: 'https://example.com/pic.png' }), // a strategy has no picture of its own
      validBot({ supportedExchanges: [] }),
      validBot({ supportedExchanges: ['dogecoin-exchange'] }),
      validBot({ status: 'active' }), // not settable on create
      validBot({ webhookSecret: 'hunter2' }), // not settable on create
      validBot({ createdBy: '507f1f77bcf86cd799439011' }),
    ];
    for (const body of bodies) {
      const res = await request(app).post('/api/admin/bots').set('Cookie', cookie).send(body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code, JSON.stringify(body)).toBe('VALIDATION_ERROR');
    }
    expect(await BotModel.countDocuments()).toBe(0);
  });

  it('rejects a non-JSON body', async () => {
    const { cookie } = await registerAdmin();
    const res = await request(app)
      .post('/api/admin/bots')
      .set('Cookie', cookie)
      .set('Content-Type', 'text/plain')
      .send('key=x');
    expect(res.status).toBe(415);
  });
});

describe('GET /api/admin/bots and /:id', () => {
  it('requires an admin', async () => {
    const { cookie: userCookie } = await registerUser('shalom@example.com');
    expect((await request(app).get('/api/admin/bots').set('Cookie', userCookie)).status).toBe(403);
    expect((await request(app).get('/api/admin/bots')).status).toBe(401);
  });

  it('lists bots of every status, newest first', async () => {
    const { cookie } = await registerAdmin();
    const first = (await createBot(cookie, { key: 'bot-one' })).body.bot;
    const second = (await createBot(cookie, { key: 'bot-two' })).body.bot;

    const res = await request(app).get('/api/admin/bots').set('Cookie', cookie);

    expect(res.status).toBe(200);
    expect(res.body.bots.map((b: { id: string }) => b.id)).toEqual([second.id, first.id]);
    expect(res.body.bots[0].webhookSecretEncrypted).toBeUndefined();
  });

  it('never answers with a picture address, even one that was stored before the field was removed (iron rule L7)', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;
    expect((await activate(cookie, bot.id)).status).toBe(200);
    // A value that an earlier version stored: the model no longer knows the field, the database may still hold it.
    await BotModel.collection.updateOne(
      { name: bot.name },
      { $set: { imageUrl: 'https://tracker.example/pic.png' } },
    );
    expect(await BotModel.collection.countDocuments({ imageUrl: { $exists: true } })).toBe(1);

    const one = await request(app).get(`/api/admin/bots/${bot.id}`).set('Cookie', cookie);
    const list = await request(app).get('/api/admin/bots').set('Cookie', cookie);
    const catalog = await request(app).get(`/api/bots/${bot.id}`).set('Cookie', cookie);

    for (const body of [one.body, list.body, catalog.body]) {
      expect(JSON.stringify(body)).not.toContain('imageUrl');
      expect(JSON.stringify(body)).not.toContain('tracker.example');
    }
  });

  it('gets one bot by id, and 404s for an unknown or malformed id', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const found = await request(app).get(`/api/admin/bots/${bot.id}`).set('Cookie', cookie);
    expect(found.status).toBe(200);
    expect(found.body.bot.id).toBe(bot.id);

    expect(
      (await request(app).get('/api/admin/bots/507f1f77bcf86cd799439011').set('Cookie', cookie))
        .status,
    ).toBe(404);
    expect((await request(app).get('/api/admin/bots/not-an-id').set('Cookie', cookie)).status).toBe(
      404,
    );
  });
});

describe('PATCH /api/admin/bots/:id', () => {
  it('updates editable fields', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app).patch(`/api/admin/bots/${bot.id}`).set('Cookie', cookie).send({
      name: 'New name',
      shortDescription: 'Short and sweet',
    });

    expect(res.status).toBe(200);
    expect(res.body.bot).toMatchObject({
      name: 'New name',
      shortDescription: 'Short and sweet',
    });
    expect(res.body.bot).not.toHaveProperty('imageUrl');
  });

  it('cannot change the key or status through this route', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app)
      .patch(`/api/admin/bots/${bot.id}`)
      .set('Cookie', cookie)
      .send({ key: 'a-new-key', status: 'active' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('does not take a picture address (a strategy has none, and one would send the visitor to another host)', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app)
      .patch(`/api/admin/bots/${bot.id}`)
      .set('Cookie', cookie)
      .send({ imageUrl: 'https://example.com/pic.png' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects an empty patch', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app)
      .patch(`/api/admin/bots/${bot.id}`)
      .set('Cookie', cookie)
      .send({});
    expect(res.status).toBe(400);
  });

  it('refuses to edit a retired bot', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;
    await activate(cookie, bot.id);
    await request(app)
      .patch(`/api/admin/bots/${bot.id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'retired' });

    const res = await request(app)
      .patch(`/api/admin/bots/${bot.id}`)
      .set('Cookie', cookie)
      .send({ name: 'Too late' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_RETIRED');
  });
});

describe('PATCH /api/admin/bots/:id/status', () => {
  it('walks the documented lifecycle', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    expect((await activate(cookie, bot.id)).status).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/admin/bots/${bot.id}/status`)
          .set('Cookie', cookie)
          .send({ status: 'paused' })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .patch(`/api/admin/bots/${bot.id}/status`)
          .set('Cookie', cookie)
          .send({ status: 'active' })
      ).status,
    ).toBe(200);
  });

  it('lets exactly one of two concurrent activations win, never a silent lost update', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const results = await Promise.all([activate(cookie, bot.id), activate(cookie, bot.id)]);
    const statuses = results.map((r) => r.status).sort();

    expect(statuses).toEqual([200, 409]);
    expect(
      (await request(app).get(`/api/admin/bots/${bot.id}`).set('Cookie', cookie)).body.bot.status,
    ).toBe('active');
  });

  it('rejects a move the lifecycle does not allow', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app)
      .patch(`/api/admin/bots/${bot.id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'paused' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('never lets a retired bot move again', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;
    await activate(cookie, bot.id);
    await request(app)
      .patch(`/api/admin/bots/${bot.id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'retired' });

    const res = await activate(cookie, bot.id);

    expect(res.status).toBe(409);
  });

  it('rejects an unknown status value', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app)
      .patch(`/api/admin/bots/${bot.id}/status`)
      .set('Cookie', cookie)
      .send({ status: 'live' });

    expect(res.status).toBe(400);
  });
});

describe('POST /api/admin/bots/:id/rotate-secret', () => {
  it('issues a new secret, different from the original', async () => {
    const { cookie } = await registerAdmin();
    const created = await createBot(cookie);

    const res = await request(app)
      .post(`/api/admin/bots/${created.body.bot.id}/rotate-secret`)
      .set('Cookie', cookie)
      .send({});

    expect(res.status).toBe(200);
    expect(typeof res.body.webhookSecret).toBe('string');
    expect(res.body.webhookSecret).not.toBe(created.body.webhookSecret);
  });

  it('requires a JSON body', async () => {
    const { cookie } = await registerAdmin();
    const created = await createBot(cookie);

    const res = await request(app)
      .post(`/api/admin/bots/${created.body.bot.id}/rotate-secret`)
      .set('Cookie', cookie);

    expect(res.status).toBe(415);
  });
});

describe('DELETE /api/admin/bots/:id', () => {
  it('deletes a draft bot', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;

    const res = await request(app).delete(`/api/admin/bots/${bot.id}`).set('Cookie', cookie);

    expect(res.status).toBe(204);
    expect(await BotModel.findById(bot.id)).toBeNull();
  });

  it('refuses to delete a bot that was ever activated', async () => {
    const { cookie } = await registerAdmin();
    const bot = (await createBot(cookie)).body.bot;
    await activate(cookie, bot.id);

    const res = await request(app).delete(`/api/admin/bots/${bot.id}`).set('Cookie', cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_NOT_DRAFT');
    expect(await BotModel.findById(bot.id)).not.toBeNull();
  });
});

describe('GET /api/bots (catalog)', () => {
  it('requires a signed-in user', async () => {
    expect((await request(app).get('/api/bots')).status).toBe(401);
  });

  it('shows only active bots - never a draft, paused or retired one - and hides admin-only fields', async () => {
    const { cookie: adminCookie } = await registerAdmin();
    await createBot(adminCookie, { key: 'draft-bot' });
    const active = (await createBot(adminCookie, { key: 'active-bot' })).body.bot;
    await activate(adminCookie, active.id);
    const paused = (await createBot(adminCookie, { key: 'paused-bot' })).body.bot;
    await activate(adminCookie, paused.id);
    await setStatus(adminCookie, paused.id, 'paused');
    const retired = (await createBot(adminCookie, { key: 'retired-bot' })).body.bot;
    await activate(adminCookie, retired.id);
    await setStatus(adminCookie, retired.id, 'retired');

    const { cookie: userCookie } = await registerUser('shalom@example.com');
    const res = await request(app).get('/api/bots').set('Cookie', userCookie);

    expect(res.status).toBe(200);
    const ids = res.body.bots.map((b: { id: string }) => b.id);
    expect(ids).toEqual([active.id]);
    expect(res.body.bots[0].key).toBeUndefined();
    expect(res.body.bots[0].createdBy).toBeUndefined();
    expect(res.body.bots[0].webhookSecretEncrypted).toBeUndefined();
  });

  it('any signed-in user can browse, admin or not', async () => {
    const { cookie: adminCookie } = await registerAdmin();
    const active = (await createBot(adminCookie)).body.bot;
    await activate(adminCookie, active.id);

    const { cookie: userCookie } = await registerUser('shalom@example.com');
    expect((await request(app).get('/api/bots').set('Cookie', userCookie)).status).toBe(200);
  });
});

describe('GET /api/bots/:id (catalog)', () => {
  it.each(['draft', 'paused', 'retired'] as const)(
    '404s for a %s bot, even to a signed-in user',
    async (status) => {
      const { cookie: adminCookie } = await registerAdmin();
      const bot = (await createBot(adminCookie)).body.bot;
      if (status !== 'draft') {
        await activate(adminCookie, bot.id);
        await setStatus(adminCookie, bot.id, status);
      }
      const { cookie: userCookie } = await registerUser('shalom@example.com');

      const res = await request(app).get(`/api/bots/${bot.id}`).set('Cookie', userCookie);

      expect(res.status).toBe(404);
    },
  );

  it('serves the bot again once an admin switches it back on', async () => {
    const { cookie: adminCookie } = await registerAdmin();
    const bot = (await createBot(adminCookie)).body.bot;
    await activate(adminCookie, bot.id);
    await setStatus(adminCookie, bot.id, 'paused');
    const { cookie: userCookie } = await registerUser('shalom@example.com');
    expect((await request(app).get(`/api/bots/${bot.id}`).set('Cookie', userCookie)).status).toBe(
      404,
    );

    await activate(adminCookie, bot.id);

    const res = await request(app).get(`/api/bots/${bot.id}`).set('Cookie', userCookie);
    expect(res.status).toBe(200);
  });

  it('200s with the catalog shape for an active bot', async () => {
    const { cookie: adminCookie } = await registerAdmin();
    const bot = (await createBot(adminCookie)).body.bot;
    await activate(adminCookie, bot.id);
    const { cookie: userCookie } = await registerUser('shalom@example.com');

    const res = await request(app).get(`/api/bots/${bot.id}`).set('Cookie', userCookie);

    expect(res.status).toBe(200);
    expect(res.body.bot).toMatchObject({ id: bot.id, status: 'active' });
    expect(res.body.bot.key).toBeUndefined();
  });
});

describe('switching a strategy off', () => {
  /** A user with a bot on `botId` - the connection is stored directly, as the connections feature is not under test here. */
  const runStrategy = async (email: string, botId: string) => {
    const { userId } = await registerUser(email, 'Runner');
    await ConnectionModel.create({
      userId,
      botId,
      account: connectionAccountFixture(),
    });
  };

  it('emails the users who run it, after answering the admin', async () => {
    const { cookie: adminCookie } = await registerAdmin();
    const bot = (await createBot(adminCookie, { name: 'BTC 1D · Strategy 1' })).body.bot;
    await activate(adminCookie, bot.id);
    await runStrategy('alice@example.com', bot.id);
    await runStrategy('bob@example.com', bot.id);
    await registerUser('bystander@example.com');
    mailer.clear();

    const res = await setStatus(adminCookie, bot.id, 'paused');

    expect(res.status).toBe(200);
    expect(res.body.bot.status).toBe('paused');
    // The mails wait in the outbox for the worker (ADR-8): the step queues them a moment after it answers, and the worker's loop sends them.
    await vi.waitFor(async () => expect(await MailOutboxModel.countDocuments({})).toBe(2));
    expect(mailer.sent).toEqual([]);
    await drainOutbox({ mailer });
    expect(mailer.sent.map((mail) => mail.to).sort()).toEqual([
      'alice@example.com',
      'bob@example.com',
    ]);
    expect(mailer.sent[0]?.subject).toContain('BTC 1D · Strategy 1');
  });

  it('still switches it off, and answers 200, when every email fails - and keeps the mails for the next try', async () => {
    const { cookie: adminCookie } = await registerAdmin();
    const bot = (await createBot(adminCookie)).body.bot;
    await activate(adminCookie, bot.id);
    await runStrategy('alice@example.com', bot.id);
    mailer.clear();
    mailer.failWith(new Error('mail provider is down'));

    try {
      const res = await setStatus(adminCookie, bot.id, 'paused');

      expect(res.status).toBe(200);
      const stored = await BotModel.findById(bot.id);
      expect(stored?.status).toBe('paused');
      await vi.waitFor(async () => expect(await MailOutboxModel.countDocuments({})).toBe(1));
      const failed = await drainOutbox({ mailer });
      expect(failed.retried).toBe(1);
      expect(await MailOutboxModel.countDocuments({ status: 'queued' })).toBe(1);
    } finally {
      mailer.failWith(null);
    }
  });
});
