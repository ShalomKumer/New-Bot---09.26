import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app.js';
import type { ExchangeAdapter } from '../../exchanges/adapter.js';
import { createTestEnv, createTestLogger, useMemoryMongo } from '../../test/helpers.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BotModel } from '../bots/bot.model.js';
import { ExchangeAccountModel } from '../exchange-accounts/exchange-account.model.js';
import { UserModel } from '../users/user.model.js';
import { ConnectionModel } from './connection.model.js';

useMemoryMongo();

const env = createTestEnv();

// Every key checked is a different sub-account, as on a real exchange where each sub-account has
// its own uid; the tests that need the same one twice live in the exchange-accounts suite.
let nextUid = 0;
const fakeBinanceAdapter: ExchangeAdapter = {
  id: 'binance',
  verifyApiKey: async () => {
    nextUid += 1;
    return { accountId: `uid-${nextUid}`, canTrade: true, canWithdraw: false };
  },
};

const app = createApp({
  env,
  logger: createTestLogger(env),
  isDatabaseConnected: () => true,
  exchangeAdapters: [fakeBinanceAdapter],
});

const PASSWORD = 'correct horse battery staple';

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
    .send({ email, password: PASSWORD, displayName });
  expect(res.status).toBe(201);
  const userId = res.body.user.id as string;
  await UserModel.updateOne({ _id: userId }, { $set: { emailVerified: true } });
  return { cookie: cookieHeader(res), userId };
};

const registerAdmin = async (email = 'admin@example.com') => {
  const { cookie, userId } = await registerUser(email, 'Admin');
  await UserModel.updateOne({ _id: userId }, { $set: { role: 'admin' } });
  return { cookie, userId };
};

let botCounter = 0;

/** A published, active bot. `supportedExchanges` defaults to binance only. */
const createActiveBot = async (adminCookie: string, overrides: Record<string, unknown> = {}) => {
  botCounter += 1;
  const created = await request(app)
    .post('/api/admin/bots')
    .set('Cookie', adminCookie)
    .send({
      key: `bot-${botCounter}`,
      name: `Bot ${botCounter}`,
      symbol: 'BTCUSDT',
      timeframe: '1D',
      ...overrides,
    });
  expect(created.status).toBe(201);
  const activated = await request(app)
    .patch(`/api/admin/bots/${created.body.bot.id}/status`)
    .set('Cookie', adminCookie)
    .send({ status: 'active' });
  expect(activated.status).toBe(200);
  return created.body.bot;
};

let subAccountCounter = 0;

const createExchangeAccount = async (cookie: string, overrides: Record<string, unknown> = {}) => {
  subAccountCounter += 1;
  const res = await request(app)
    .post('/api/exchange-accounts')
    .set('Cookie', cookie)
    .send({
      exchange: 'binance',
      label: 'BTC bot sub-account',
      subAccountRef: `sub-${subAccountCounter}`,
      apiKey: 'a-valid-looking-key',
      apiSecret: 'a-valid-looking-secret',
      ...overrides,
    });
  expect(res.status).toBe(201);
  return res.body.exchangeAccount;
};

const connect = (cookie: string, botId: string, exchangeAccountId: string) =>
  request(app).post('/api/connections').set('Cookie', cookie).send({ botId, exchangeAccountId });

describe('POST /api/connections', () => {
  it('requires a signed-in user', async () => {
    const res = await request(app)
      .post('/api/connections')
      .send({ botId: '507f1f77bcf86cd799439011', exchangeAccountId: '507f1f77bcf86cd799439012' });
    expect(res.status).toBe(401);
  });

  it('refuses a signed-in user whose email is not verified', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ email: 'unverified@example.com', password: PASSWORD, displayName: 'Shalom' });
    const res2 = await connect(
      cookieHeader(res),
      '507f1f77bcf86cd799439011',
      '507f1f77bcf86cd799439012',
    );
    expect(res2.status).toBe(403);
    expect(res2.body.error.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it("connects an active bot to the caller's own usable exchange account", async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user, userId } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);

    const res = await connect(user, bot.id, account.id);

    expect(res.status).toBe(201);
    expect(res.body.connection).toMatchObject({
      botId: bot.id,
      exchangeAccountId: account.id,
      status: 'active',
    });
    // Audit writes are fire-and-forget; give them a tick to land.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(
      await AuditLogModel.countDocuments({ action: 'connection.create', actorUserId: userId }),
    ).toBe(1);
  });

  it('404s for a bot that does not exist', async () => {
    const { cookie: user } = await registerUser('shalom@example.com');
    const account = await createExchangeAccount(user);

    const res = await connect(user, '507f1f77bcf86cd799439011', account.id);

    expect(res.status).toBe(404);
  });

  it('refuses a bot that is not active (draft)', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const draft = await request(app)
      .post('/api/admin/bots')
      .set('Cookie', admin)
      .send({ key: 'draft-bot', name: 'Draft', symbol: 'BTCUSDT', timeframe: '1D' });
    const account = await createExchangeAccount(user);

    const res = await connect(user, draft.body.bot.id, account.id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_NOT_ACTIVE');
  });

  it('404s for an exchange account that does not exist or belongs to someone else', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const bot = await createActiveBot(admin);
    const bobsAccount = await createExchangeAccount(bob);

    expect((await connect(alice, bot.id, '507f1f77bcf86cd799439011')).status).toBe(404);
    expect((await connect(alice, bot.id, bobsAccount.id)).status).toBe(404);
  });

  it('refuses an exchange account that is not usable', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    await ExchangeAccountModel.updateOne({ _id: account.id }, { $set: { isUsable: false } });

    const res = await connect(user, bot.id, account.id);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_NOT_USABLE');
  });

  it("refuses when the bot does not support the account's exchange", async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin, { supportedExchanges: ['bybit'] });
    const account = await createExchangeAccount(user);

    const res = await connect(user, bot.id, account.id);

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EXCHANGE_NOT_SUPPORTED_BY_BOT');
  });

  it('refuses a second connection to the same bot', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const first = await createExchangeAccount(user);
    const second = await createExchangeAccount(user);

    expect((await connect(user, bot.id, first.id)).status).toBe(201);
    const res = await connect(user, bot.id, second.id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_CONNECTED_TO_BOT');
  });

  it('refuses to connect an exchange account that already trades another bot', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const firstBot = await createActiveBot(admin);
    const secondBot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);

    expect((await connect(user, firstBot.id, account.id)).status).toBe(201);
    const res = await connect(user, secondBot.id, account.id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_ALREADY_CONNECTED');
  });

  it('rejects malformed ids', async () => {
    const { cookie: user } = await registerUser('shalom@example.com');
    const res = await connect(user, 'not-an-id', 'also-not-an-id');
    expect(res.status).toBe(400);
  });

  it('rejects a non-JSON body', async () => {
    const { cookie: user } = await registerUser('shalom@example.com');
    const res = await request(app)
      .post('/api/connections')
      .set('Cookie', user)
      .set('Content-Type', 'text/plain')
      .send('botId=x');
    expect(res.status).toBe(415);
  });
});

describe('GET /api/connections and /:id', () => {
  it("only ever lists the caller's own connections", async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const bot = await createActiveBot(admin);
    const aliceAccount = await createExchangeAccount(alice);
    const bobAccount = await createExchangeAccount(bob);
    await connect(alice, bot.id, aliceAccount.id);
    await connect(bob, bot.id, bobAccount.id);

    const res = await request(app).get('/api/connections').set('Cookie', alice);

    expect(res.status).toBe(200);
    expect(res.body.connections).toHaveLength(1);
    expect(res.body.connections[0].exchangeAccountId).toBe(aliceAccount.id);
  });

  it("404s for another user's connection", async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(alice);
    const created = (await connect(alice, bot.id, account.id)).body.connection;

    const res = await request(app).get(`/api/connections/${created.id}`).set('Cookie', bob);

    expect(res.status).toBe(404);
  });
});

describe('the bot summary inside a connection', () => {
  const setBotStatus = (adminCookie: string, botId: string, status: string) =>
    request(app)
      .patch(`/api/admin/bots/${botId}/status`)
      .set('Cookie', adminCookie)
      .send({ status });

  it('names the bot on create, get, list and status change - and nothing more', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin, { name: 'BTC 1D · Strategy 1' });
    const account = await createExchangeAccount(user);

    const created = await connect(user, bot.id, account.id);
    const id = created.body.connection.id as string;
    const fetched = await request(app).get(`/api/connections/${id}`).set('Cookie', user);
    const listed = await request(app).get('/api/connections').set('Cookie', user);
    const toggled = await request(app)
      .patch(`/api/connections/${id}/status`)
      .set('Cookie', user)
      .send({ status: 'paused' });

    const expected = {
      id: bot.id,
      name: 'BTC 1D · Strategy 1',
      symbol: 'BTCUSDT',
      timeframe: '1D',
      status: 'active',
    };
    expect(created.body.connection.bot).toEqual(expected);
    expect(fetched.body.connection.bot).toEqual(expected);
    expect(listed.body.connections[0].bot).toEqual(expected);
    expect(toggled.body.connection.bot).toEqual(expected);
  });

  it('never carries the key, the secret, or who created the bot', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    await connect(user, bot.id, account.id);

    const res = await request(app).get('/api/connections').set('Cookie', user);

    expect(Object.keys(res.body.connections[0].bot).sort()).toEqual([
      'id',
      'name',
      'status',
      'symbol',
      'timeframe',
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/webhookSecret|createdBy|"key"/);
  });

  it.each(['paused', 'retired'] as const)(
    'still names a bot an admin switched to %s, and says so',
    async (status) => {
      const { cookie: admin } = await registerAdmin();
      const { cookie: user } = await registerUser('shalom@example.com');
      const bot = await createActiveBot(admin);
      const account = await createExchangeAccount(user);
      await connect(user, bot.id, account.id);
      await setBotStatus(admin, bot.id, status);

      const res = await request(app).get('/api/connections').set('Cookie', user);

      expect(res.body.connections[0].bot).toMatchObject({ name: bot.name, status });
    },
  );

  it('returns bot: null, not an error, when the bot document is gone', async () => {
    const { userId, cookie: user } = await registerUser('shalom@example.com');
    await ConnectionModel.create({
      userId,
      botId: new Types.ObjectId(),
      exchangeAccountId: new Types.ObjectId(),
    });

    const res = await request(app).get('/api/connections').set('Cookie', user);

    expect(res.status).toBe(200);
    expect(res.body.connections).toHaveLength(1);
    expect(res.body.connections[0].bot).toBeNull();
  });

  it('gives each connection its own bot', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const first = await createActiveBot(admin);
    const second = await createActiveBot(admin);
    await connect(user, first.id, (await createExchangeAccount(user)).id);
    await connect(user, second.id, (await createExchangeAccount(user)).id);

    const res = await request(app).get('/api/connections').set('Cookie', user);

    const names = res.body.connections.map((c: { bot: { name: string } }) => c.bot.name);
    expect(names.sort()).toEqual([first.name, second.name].sort());
  });
});

describe('PATCH /api/connections/:id/status', () => {
  it('lets the user toggle between active and paused', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    const connection = (await connect(user, bot.id, account.id)).body.connection;

    const paused = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'paused' });
    expect(paused.status).toBe(200);
    expect(paused.body.connection.status).toBe('paused');

    const reactivated = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'active' });
    expect(reactivated.status).toBe(200);
    expect(reactivated.body.connection.status).toBe('active');
  });

  it('rejects "disabled" as a value the user may request', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    const connection = (await connect(user, bot.id, account.id)).body.connection;

    const res = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'disabled' });

    expect(res.status).toBe(400);
  });

  it('never lets the user move a disabled connection back on their own', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    const connection = (await connect(user, bot.id, account.id)).body.connection;
    await ConnectionModel.updateOne({ _id: connection.id }, { $set: { status: 'disabled' } });

    const res = await request(app)
      .patch(`/api/connections/${connection.id}/status`)
      .set('Cookie', user)
      .send({ status: 'active' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATUS_TRANSITION');
  });
});

describe('DELETE /api/connections/:id', () => {
  it('deletes the connection and frees the exchange account for a new one', async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const firstBot = await createActiveBot(admin);
    const secondBot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    const connection = (await connect(user, firstBot.id, account.id)).body.connection;

    const res = await request(app).delete(`/api/connections/${connection.id}`).set('Cookie', user);

    expect(res.status).toBe(204);
    expect(await ConnectionModel.findById(connection.id)).toBeNull();

    const reconnected = await connect(user, secondBot.id, account.id);
    expect(reconnected.status).toBe(201);
  });

  it("404s deleting another user's connection", async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: alice } = await registerUser('alice@example.com', 'Alice');
    const { cookie: bob } = await registerUser('bob@example.com', 'Bob');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(alice);
    const connection = (await connect(alice, bot.id, account.id)).body.connection;

    const res = await request(app).delete(`/api/connections/${connection.id}`).set('Cookie', bob);

    expect(res.status).toBe(404);
    expect(await ConnectionModel.findById(connection.id)).not.toBeNull();
  });
});

describe('turning a bot on and off', () => {
  const setBotStatus = (adminCookie: string, botId: string, status: string) =>
    request(app)
      .patch(`/api/admin/bots/${botId}/status`)
      .set('Cookie', adminCookie)
      .send({ status });

  const setStatus = (cookie: string, id: string, status: 'active' | 'paused') =>
    request(app).patch(`/api/connections/${id}/status`).set('Cookie', cookie).send({ status });

  const setup = async () => {
    const { cookie: admin } = await registerAdmin();
    const { cookie: user } = await registerUser('shalom@example.com');
    const bot = await createActiveBot(admin);
    const account = await createExchangeAccount(user);
    const connection = (await connect(user, bot.id, account.id)).body.connection;
    return { admin, user, bot, account, connection };
  };

  it("stops the user's bot when an admin switches the strategy off, and says it was the strategy", async () => {
    const { admin, user, bot, connection } = await setup();

    await setBotStatus(admin, bot.id, 'paused');

    const res = await request(app).get(`/api/connections/${connection.id}`).set('Cookie', user);
    expect(res.body.connection.status).toBe('paused');
    expect(res.body.connection.pauseReason).toBe('strategy_deactivated');
    expect(res.body.connection.bot.status).toBe('paused');
  });

  it('refuses to turn a bot on while its strategy is off - the user cannot override the admin', async () => {
    const { admin, user, bot, connection } = await setup();
    await setBotStatus(admin, bot.id, 'paused');

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_NOT_ACTIVE');
    const stored = await ConnectionModel.findById(connection.id);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBe('strategy_deactivated');
  });

  it('keeps the bot off when the strategy comes back, and lets only the owner turn it on', async () => {
    const { admin, user, bot, connection } = await setup();
    await setBotStatus(admin, bot.id, 'paused');
    await setBotStatus(admin, bot.id, 'active');

    const afterwards = await request(app)
      .get(`/api/connections/${connection.id}`)
      .set('Cookie', user);
    expect(afterwards.body.connection.status).toBe('paused');
    expect(afterwards.body.connection.pauseReason).toBe('strategy_deactivated');

    const resumed = await setStatus(user, connection.id, 'active');

    expect(resumed.status).toBe(200);
    expect(resumed.body.connection.status).toBe('active');
    expect(resumed.body.connection.pauseReason).toBeUndefined();
  });

  it('clears the reason once the owner acts, so a later pause is theirs', async () => {
    const { admin, user, bot, connection } = await setup();
    await setBotStatus(admin, bot.id, 'paused');
    await setBotStatus(admin, bot.id, 'active');
    await setStatus(user, connection.id, 'active');

    const paused = await setStatus(user, connection.id, 'paused');

    expect(paused.status).toBe(200);
    expect(paused.body.connection.pauseReason).toBeUndefined();
    expect((await ConnectionModel.findById(connection.id))?.pauseReason).toBeUndefined();
  });

  it('refuses to turn a bot on when its exchange account is no longer usable', async () => {
    const { user, account, connection } = await setup();
    await setStatus(user, connection.id, 'paused');
    await ExchangeAccountModel.updateOne({ _id: account.id }, { $set: { isUsable: false } });

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('EXCHANGE_ACCOUNT_NOT_USABLE');
    expect((await ConnectionModel.findById(connection.id))?.status).toBe('paused');
  });

  it('always lets the owner turn a bot off, even when its account is unusable', async () => {
    const { user, account, connection } = await setup();
    await ExchangeAccountModel.updateOne({ _id: account.id }, { $set: { isUsable: false } });

    const res = await setStatus(user, connection.id, 'paused');

    expect(res.status).toBe(200);
    expect(res.body.connection.status).toBe('paused');
  });

  it('puts the bot straight back when the strategy is switched off between the check and the write', async () => {
    const { user, bot, connection } = await setup();
    await setStatus(user, connection.id, 'paused');
    // The admin's switch-off lands exactly between our guard and our write.
    const write = ConnectionModel.findOneAndUpdate.bind(ConnectionModel);
    vi.spyOn(ConnectionModel, 'findOneAndUpdate').mockImplementationOnce((async (
      ...args: Parameters<typeof write>
    ) => {
      await BotModel.updateOne({ _id: bot.id }, { $set: { status: 'paused' } });
      return write(...args);
    }) as unknown as typeof ConnectionModel.findOneAndUpdate);

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('BOT_NOT_ACTIVE');
    const stored = await ConnectionModel.findById(connection.id);
    expect(stored?.status).toBe('paused');
    expect(stored?.pauseReason).toBe('strategy_deactivated');
    vi.restoreAllMocks();
  });

  it('turns a bot on normally when the strategy is active and the account is usable', async () => {
    const { user, connection } = await setup();
    await setStatus(user, connection.id, 'paused');

    const res = await setStatus(user, connection.id, 'active');

    expect(res.status).toBe(200);
    expect(res.body.connection.status).toBe('active');
  });
});
