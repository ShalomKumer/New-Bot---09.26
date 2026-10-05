import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  AuditLogModel,
  BotModel,
  ConnectionModel,
  ExchangeAccountModel,
  OrderModel,
  SignalModel,
  UserModel,
} from './models.js';

let server: MongoMemoryServer;

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  // Unique indexes are the whole point of these tests - they must exist.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
}, 180_000);

afterEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await server.stop();
});

const encrypted = () => ({ v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' });

const makeUser = async (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: `user${Math.random().toString(36).slice(2)}@example.com`,
    displayName: 'Test User',
    passwordHash: 'argon2id$fake',
    ...overrides,
  });

const makeBot = async (userId: Types.ObjectId, overrides: Record<string, unknown> = {}) =>
  BotModel.create({
    key: `bot-${Math.random().toString(36).slice(2, 8)}`,
    name: 'BTC daily',
    symbol: 'BTCUSDT',
    timeframe: '1D',
    createdBy: userId,
    webhookSecretEncrypted: encrypted(),
    ...overrides,
  });

const makeAccount = async (userId: Types.ObjectId, overrides: Record<string, unknown> = {}) =>
  ExchangeAccountModel.create({
    userId,
    exchange: 'binance',
    label: 'BTC sub-account',
    subAccountRef: `sub-${Math.random().toString(36).slice(2, 8)}`,
    exchangeUid: `uid-${Math.random().toString(36).slice(2, 10)}`,
    apiKeyEncrypted: encrypted(),
    apiSecretEncrypted: encrypted(),
    permissions: { canTrade: true, canWithdraw: false },
    ...overrides,
  });

describe('User', () => {
  it('requires either a password or a Google account', async () => {
    await expect(
      UserModel.create({ email: 'nologin@example.com', displayName: 'No Login' }),
    ).rejects.toThrow(/password or a linked Google account/);
  });

  it('accepts a Google-only account', async () => {
    const user = await makeUser({ passwordHash: undefined, googleId: 'google-sub-123' });
    expect(user.googleId).toBe('google-sub-123');
  });

  it('normalises email to lowercase and enforces uniqueness', async () => {
    await makeUser({ email: 'Person@Example.COM' });
    await expect(makeUser({ email: 'person@example.com' })).rejects.toThrow();
  });

  it('never serialises the password hash or 2FA secret', async () => {
    const user = await makeUser({ twoFactorSecret: 'totp-secret' });
    const json = JSON.stringify(user.toJSON());

    expect(json).not.toContain('argon2id$fake');
    expect(json).not.toContain('totp-secret');
    expect(json).not.toContain('passwordHash');
  });

  it('does not load the password hash on a normal query', async () => {
    const created = await makeUser();
    const found = await UserModel.findById(created._id);

    expect(found).not.toBeNull();
    expect(found?.passwordHash).toBeUndefined();
  });
});

describe('ExchangeAccount', () => {
  it('refuses to store a key that can withdraw funds', async () => {
    const user = await makeUser();
    await expect(
      makeAccount(user._id, { permissions: { canTrade: true, canWithdraw: true } }),
    ).rejects.toThrow(/withdrawal permission/);
  });

  it('never exposes credentials through toJSON or a normal query', async () => {
    const user = await makeUser();
    const account = await makeAccount(user._id);

    expect(JSON.stringify(account.toJSON())).not.toContain('ciphertext');

    const found = await ExchangeAccountModel.findById(account._id);
    expect(found?.apiKeyEncrypted).toBeUndefined();
    expect(found?.apiSecretEncrypted).toBeUndefined();
  });

  it('does not treat the typed reference as an identity: two accounts may share a label', async () => {
    const user = await makeUser();
    await makeAccount(user._id, { subAccountRef: 'sub-a', exchangeUid: 'uid-1' });

    await expect(
      makeAccount(user._id, { subAccountRef: 'sub-a', exchangeUid: 'uid-2' }),
    ).resolves.toBeDefined();
  });

  it('rejects registering the same sub-account twice', async () => {
    const user = await makeUser();
    await makeAccount(user._id, { subAccountRef: 'sub-a', exchangeUid: 'uid-1' });

    await expect(
      makeAccount(user._id, { subAccountRef: 'sub-a', exchangeUid: 'uid-1' }),
    ).rejects.toThrow(/E11000/);
  });

  it('refuses the same exchange account twice, however it is named and whoever adds it', async () => {
    const alice = await makeUser();
    const bob = await makeUser();
    await makeAccount(alice._id, { exchangeUid: 'uid-1' });

    await expect(
      makeAccount(alice._id, { exchangeUid: 'uid-1', subAccountRef: 'spelled-differently' }),
    ).rejects.toThrow(/E11000/);
    await expect(makeAccount(bob._id, { exchangeUid: 'uid-1' })).rejects.toThrow(/E11000/);
  });

  it('allows the same uid on a different exchange', async () => {
    const user = await makeUser();
    await makeAccount(user._id, { exchange: 'binance', exchangeUid: 'uid-1' });

    await expect(
      makeAccount(user._id, { exchange: 'bybit', exchangeUid: 'uid-1' }),
    ).resolves.toBeDefined();
  });

  it('will not store an account that does not say which exchange account it is', async () => {
    const user = await makeUser();

    await expect(makeAccount(user._id, { exchangeUid: undefined })).rejects.toThrow(/exchangeUid/);
    await expect(makeAccount(user._id, { exchangeUid: '   ' })).rejects.toThrow(/exchangeUid/);
  });

  it('keeps the exchange uid out of the JSON a client would see', async () => {
    const user = await makeUser();
    const account = await makeAccount(user._id, { exchangeUid: 'uid-secret-ish' });

    expect(JSON.stringify(account.toJSON())).not.toContain('uid-secret-ish');
  });
});

describe('Connection', () => {
  it('links a user, a bot, and a sub-account', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const account = await makeAccount(user._id);

    const connection = await ConnectionModel.create({
      userId: user._id,
      botId: bot._id,
      exchangeAccountId: account._id,
    });

    expect(connection.status).toBe('active');
  });

  it('refuses to connect the same sub-account to two different bots', async () => {
    // This is the constraint that makes "trade 100% of the balance" safe.
    // Without it, two bots would fight over one balance.
    const user = await makeUser();
    const botA = await makeBot(user._id);
    const botB = await makeBot(user._id);
    const account = await makeAccount(user._id);

    await ConnectionModel.create({
      userId: user._id,
      botId: botA._id,
      exchangeAccountId: account._id,
    });

    await expect(
      ConnectionModel.create({
        userId: user._id,
        botId: botB._id,
        exchangeAccountId: account._id,
      }),
    ).rejects.toThrow();
  });

  it('refuses to subscribe the same user to the same bot twice', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const accountA = await makeAccount(user._id);
    const accountB = await makeAccount(user._id);

    await ConnectionModel.create({
      userId: user._id,
      botId: bot._id,
      exchangeAccountId: accountA._id,
    });

    await expect(
      ConnectionModel.create({
        userId: user._id,
        botId: bot._id,
        exchangeAccountId: accountB._id,
      }),
    ).rejects.toThrow();
  });
});

describe('Bot', () => {
  it('rejects a key that is not url-safe lowercase', async () => {
    const user = await makeUser();
    await expect(makeBot(user._id, { key: 'Bad Key!' })).rejects.toThrow();
    await expect(makeBot(user._id, { key: '-leading' })).rejects.toThrow();
  });

  it('enforces a unique key across bots', async () => {
    const user = await makeUser();
    await makeBot(user._id, { key: 'btc-daily' });
    await expect(makeBot(user._id, { key: 'btc-daily' })).rejects.toThrow();
  });

  it('starts as a draft so a half-configured bot cannot trade', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    expect(bot.status).toBe('draft');
  });

  it('never serialises the webhook secret', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    expect(JSON.stringify(bot.toJSON())).not.toContain('ciphertext');
  });

  it('rejects a malformed symbol or timeframe even outside the API layer', async () => {
    const user = await makeUser();
    await expect(makeBot(user._id, { symbol: 'BT' })).rejects.toThrow();
    await expect(makeBot(user._id, { symbol: 'BTC-USDT' })).rejects.toThrow();
    await expect(makeBot(user._id, { timeframe: 'daily' })).rejects.toThrow();
    await expect(makeBot(user._id, { timeframe: '0m' })).rejects.toThrow();
  });
});

describe('Signal', () => {
  it('starts pending with no attempts', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);

    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      dedupeKey: 'bot-1:buy:1700000000',
    });

    expect(signal.status).toBe('pending');
    expect(signal.attempts).toBe(0);
  });

  it('rejects a replayed alert with the same fingerprint', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const dedupeKey = 'bot-1:buy:1700000000';

    await SignalModel.create({ botId: bot._id, action: 'buy', symbol: 'BTCUSDT', dedupeKey });

    await expect(
      SignalModel.create({ botId: bot._id, action: 'buy', symbol: 'BTCUSDT', dedupeKey }),
    ).rejects.toThrow();
  });
});

describe('Order', () => {
  const makeOrder = (
    signalId: Types.ObjectId,
    connectionId: Types.ObjectId,
    userId: Types.ObjectId,
    clientOrderId: string,
  ) =>
    OrderModel.create({
      signalId,
      connectionId,
      userId,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId,
    });

  it('allows exactly one order per signal per connection', async () => {
    // The database-level guarantee against double-trading one person.
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const account = await makeAccount(user._id);
    const connection = await ConnectionModel.create({
      userId: user._id,
      botId: bot._id,
      exchangeAccountId: account._id,
    });
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      dedupeKey: 'k1',
    });

    await makeOrder(signal._id, connection._id, user._id, 'client-1');

    await expect(makeOrder(signal._id, connection._id, user._id, 'client-2')).rejects.toThrow();
  });

  it('enforces a globally unique client order id', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const accountA = await makeAccount(user._id);
    const accountB = await makeAccount(user._id);
    const botB = await makeBot(user._id);

    const connectionA = await ConnectionModel.create({
      userId: user._id,
      botId: bot._id,
      exchangeAccountId: accountA._id,
    });
    const connectionB = await ConnectionModel.create({
      userId: user._id,
      botId: botB._id,
      exchangeAccountId: accountB._id,
    });
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      dedupeKey: 'k2',
    });

    await makeOrder(signal._id, connectionA._id, user._id, 'same-client-id');

    await expect(
      makeOrder(signal._id, connectionB._id, user._id, 'same-client-id'),
    ).rejects.toThrow();
  });

  it('keeps amounts as strings so precision is never lost', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const account = await makeAccount(user._id);
    const connection = await ConnectionModel.create({
      userId: user._id,
      botId: bot._id,
      exchangeAccountId: account._id,
    });
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      dedupeKey: 'k3',
    });

    const order = await OrderModel.create({
      signalId: signal._id,
      connectionId: connection._id,
      userId: user._id,
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId: 'precise-1',
      executedQuantity: '0.00000001',
      averagePrice: '64123.45678901',
    });

    expect(order.executedQuantity).toBe('0.00000001');
    expect(order.averagePrice).toBe('64123.45678901');
  });
});

describe('AuditLog', () => {
  it('records an anonymous failed sign-in', async () => {
    const entry = await AuditLogModel.create({
      action: 'auth.login',
      outcome: 'failure',
      ip: '203.0.113.9',
    });

    expect(entry.actorUserId).toBeUndefined();
    expect(entry.outcome).toBe('failure');
    expect(entry.createdAt).toBeInstanceOf(Date);
  });
});
