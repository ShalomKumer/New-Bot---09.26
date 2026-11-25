import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { orderContextFixture } from '../../test/engine-fixtures.js';
import { connectionAccountFixture } from '../../test/helpers.js';
import {
  AuditLogModel,
  BotModel,
  ConnectionModel,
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

/** A user's bot: `account` overrides the sub-account it runs on. */
const makeConnection = async (
  userId: Types.ObjectId,
  botId: Types.ObjectId,
  account: Record<string, unknown> = {},
) => ConnectionModel.create({ userId, botId, account: connectionAccountFixture(account) });

describe('the registry', () => {
  // Production runs with `autoIndex: false`: an index exists there only because `db:indexes` built it
  // from the models this registry imports. A model left out has no unique index and no TTL.
  it('has every model file of the codebase, so db:indexes builds its indexes', () => {
    const modules = fileURLToPath(new URL('../../modules/', import.meta.url));
    const source = readFileSync(fileURLToPath(new URL('./models.ts', import.meta.url)), 'utf8');
    // Only code counts: a path in a comment, or a type-only export (nothing runs), registers nothing.
    const registry = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const files = readdirSync(modules, { recursive: true, encoding: 'utf8' })
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => file.endsWith('.model.ts'));

    expect(files).toContain('users/user.model.ts');
    for (const file of files) {
      const path = `../../modules/${file.replace(/\.ts$/, '.js')}`;
      expect(registry, file).toContain(`from '${path}'`);
      expect(registry, file).not.toMatch(
        new RegExp(`export\\s+type\\s*\\{[^}]*\\}\\s*from\\s*'${path.replaceAll('.', '\\.')}'`),
      );
    }
  });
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

  it('never serialises the password hash or anything of the 2FA', async () => {
    const sealed = (ciphertext: string) => ({ v: 1, iv: 'aXY=', ciphertext, tag: 'dGFn' });
    const user = await makeUser({
      twoFactorSecret: sealed('sealed-secret'),
      twoFactorPendingSecret: sealed('sealed-pending'),
      twoFactorPendingUntil: new Date(),
      twoFactorLastStep: 12345,
      twoFactorFailedCount: 3,
      twoFactorLockedUntil: new Date(),
    });
    const json = JSON.stringify(user.toJSON());

    expect(json).not.toContain('argon2id$fake');
    expect(json).not.toContain('passwordHash');
    expect(json).not.toContain('sealed-secret');
    expect(json).not.toContain('sealed-pending');
    expect(json).not.toMatch(/twoFactor(Secret|Pending|LastStep|FailedCount|LockedUntil)/);
  });

  it('does not load the password hash or the 2FA secrets on a normal query', async () => {
    const created = await makeUser({
      twoFactorSecret: { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' },
    });
    const found = await UserModel.findById(created._id);

    expect(found).not.toBeNull();
    expect(found?.passwordHash).toBeUndefined();
    expect(found?.twoFactorSecret).toBeUndefined();
  });
});

describe('Connection', () => {
  it('is a user, a strategy, and the sub-account it runs on', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);

    const connection = await makeConnection(user._id, bot._id);

    expect(connection.status).toBe('active');
    expect(connection.account.isUsable).toBe(true);
  });

  it('does not exist without its sub-account', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);

    await expect(ConnectionModel.create({ userId: user._id, botId: bot._id })).rejects.toThrow(
      /account/,
    );
  });

  it('refuses to store a key that can withdraw funds', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);

    await expect(
      makeConnection(user._id, bot._id, { permissions: { canTrade: true, canWithdraw: true } }),
    ).rejects.toThrow(/withdrawal permission/);
  });

  describe('an update cannot store a key that can withdraw either', () => {
    const setup = async () => {
      const user = await makeUser();
      const bot = await makeBot(user._id);
      return makeConnection(user._id, bot._id);
    };

    it.each([
      ['the flag set to true', { 'account.permissions.canWithdraw': true }],
      ['the flag set to something that is not false', { 'account.permissions.canWithdraw': 'no' }],
      ['the flag set to nothing', { 'account.permissions.canWithdraw': null }],
      [
        'permissions with the flag true',
        { 'account.permissions': { canTrade: true, canWithdraw: true } },
      ],
      ['permissions that leave the flag out', { 'account.permissions': { canTrade: true } }],
      ['permissions that are not an object', { 'account.permissions': 'fine' }],
      [
        'a whole account with the flag true',
        {
          account: connectionAccountFixture({ permissions: { canTrade: true, canWithdraw: true } }),
        },
      ],
      [
        'a whole account with no permissions',
        { account: { ...connectionAccountFixture(), permissions: undefined } },
      ],
    ])('refuses %s, whichever update method is used', async (_name, $set) => {
      const connection = await setup();

      await expect(
        ConnectionModel.findOneAndUpdate({ _id: connection._id }, { $set }),
      ).rejects.toThrow(/withdrawal permission/);
      await expect(ConnectionModel.updateOne({ _id: connection._id }, { $set })).rejects.toThrow(
        /withdrawal permission/,
      );
      await expect(ConnectionModel.updateMany({ _id: connection._id }, { $set })).rejects.toThrow(
        /withdrawal permission/,
      );
      const stored = await ConnectionModel.findById(connection._id);
      expect(stored?.account.permissions?.canWithdraw).toBe(false);
    });

    it.each([
      [
        'without $set (Mongoose wraps the fields in one)',
        { 'account.permissions.canWithdraw': true },
      ],
      [
        'through $setOnInsert on an upsert',
        { $setOnInsert: { 'account.permissions.canWithdraw': true } },
      ],
    ])('refuses an update written %s', async (_name, update) => {
      const connection = await setup();

      await expect(
        ConnectionModel.updateOne({ _id: connection._id }, update as never),
      ).rejects.toThrow(/withdrawal permission/);
      const stored = await ConnectionModel.findById(connection._id);
      expect(stored?.account.permissions?.canWithdraw).toBe(false);
    });

    it('lets an update that says the key cannot withdraw through', async () => {
      const connection = await setup();

      await ConnectionModel.updateOne(
        { _id: connection._id },
        { $set: { 'account.permissions.canWithdraw': false, 'account.isUsable': false } },
      );
      await ConnectionModel.findOneAndUpdate(
        { _id: connection._id },
        { $set: { 'account.permissions': { canTrade: true, canWithdraw: false } } },
      );

      const stored = await ConnectionModel.findById(connection._id);
      expect(stored?.account.isUsable).toBe(false);
    });

    it('does not get in the way of an update that does not touch permissions', async () => {
      const connection = await setup();

      await ConnectionModel.updateOne({ _id: connection._id }, { $set: { status: 'paused' } });
      await ConnectionModel.updateOne({ _id: connection._id }, { $set: { 'account.label': 'x' } });
      await ConnectionModel.updateOne({ _id: connection._id }, { $unset: { pauseReason: 1 } });

      const stored = await ConnectionModel.findById(connection._id);
      expect(stored).toMatchObject({ status: 'paused', account: { label: 'x' } });
    });
  });

  it('never exposes credentials through toJSON or a normal query', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id);

    expect(JSON.stringify(connection.toJSON())).not.toContain('ciphertext');

    const found = await ConnectionModel.findById(connection._id);
    expect(found?.account.apiKeyEncrypted).toBeUndefined();
    expect(found?.account.apiSecretEncrypted).toBeUndefined();
  });

  it('gives the keys only to a query that asks for them by name', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id);

    const found = await ConnectionModel.findById(connection._id).select(
      '+account.apiKeyEncrypted +account.apiSecretEncrypted',
    );

    expect(found?.account.apiKeyEncrypted?.ciphertext).toBe('Y3Q=');
    expect(found?.account.apiSecretEncrypted?.ciphertext).toBe('Y3Q=');
  });

  it('does not hand the keys back on the document an update returns either', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id);

    const renamed = await ConnectionModel.findOneAndUpdate(
      { _id: connection._id },
      { $set: { 'account.label': 'Renamed' } },
      { returnDocument: 'after' },
    );

    expect(renamed?.account.label).toBe('Renamed');
    expect(renamed?.account.apiKeyEncrypted).toBeUndefined();
    expect(renamed?.account.apiSecretEncrypted).toBeUndefined();
  });

  it('keeps the exchange uid out of the JSON a client would see', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id, { exchangeUid: 'uid-secret-ish' });

    expect(JSON.stringify(connection.toJSON())).not.toContain('uid-secret-ish');
  });

  it('refuses the same sub-account on a second strategy, however it is named and whoever adds it', async () => {
    // This is the constraint that makes "trade 100% of the balance" safe.
    // Without it, two bots would fight over one balance.
    const alice = await makeUser();
    const bob = await makeUser();
    const botA = await makeBot(alice._id);
    const botB = await makeBot(alice._id);
    await makeConnection(alice._id, botA._id, { exchangeUid: 'uid-1' });

    await expect(
      makeConnection(alice._id, botB._id, {
        exchangeUid: 'uid-1',
        subAccountRef: 'spelled-differently',
      }),
    ).rejects.toThrow(/E11000/);
    await expect(makeConnection(bob._id, botB._id, { exchangeUid: 'uid-1' })).rejects.toThrow(
      /E11000/,
    );
  });

  it('allows the same uid on a different exchange', async () => {
    const user = await makeUser();
    const botA = await makeBot(user._id);
    const botB = await makeBot(user._id);
    await makeConnection(user._id, botA._id, { exchange: 'binance', exchangeUid: 'uid-1' });

    await expect(
      makeConnection(user._id, botB._id, { exchange: 'bybit', exchangeUid: 'uid-1' }),
    ).resolves.toBeDefined();
  });

  it('treats the same uid on the testnet and on the real exchange as two accounts, and refuses it twice on one network', async () => {
    // The two worlds number their accounts on their own: the identity of a sub-account is the exchange, the network and the id.
    const user = await makeUser();
    const botA = await makeBot(user._id);
    const botB = await makeBot(user._id);
    const botC = await makeBot(user._id);
    await makeConnection(user._id, botA._id, { network: 'testnet', exchangeUid: 'uid-1' });

    await expect(
      makeConnection(user._id, botB._id, { network: 'mainnet', exchangeUid: 'uid-1' }),
    ).resolves.toBeDefined();
    await expect(
      makeConnection(user._id, botC._id, { network: 'mainnet', exchangeUid: 'uid-1' }),
    ).rejects.toThrow(/E11000/);
  });

  it('gives a bot made without a network the testnet, and refuses a network that does not exist', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const made = await makeConnection(user._id, bot._id, { exchangeUid: 'uid-default' });
    expect(made.account.network).toBe('testnet');

    const other = await makeBot(user._id);
    await expect(
      makeConnection(user._id, other._id, { network: 'live', exchangeUid: 'uid-live' }),
    ).rejects.toThrow(/network/);
  });

  it('does not treat the typed reference as an identity: two sub-accounts may share it', async () => {
    const user = await makeUser();
    const botA = await makeBot(user._id);
    const botB = await makeBot(user._id);
    await makeConnection(user._id, botA._id, { subAccountRef: 'sub-a', exchangeUid: 'uid-1' });

    await expect(
      makeConnection(user._id, botB._id, { subAccountRef: 'sub-a', exchangeUid: 'uid-2' }),
    ).resolves.toBeDefined();
  });

  it('will not store a sub-account that does not say which exchange account it is', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);

    await expect(makeConnection(user._id, bot._id, { exchangeUid: undefined })).rejects.toThrow(
      /exchangeUid/,
    );
    await expect(makeConnection(user._id, bot._id, { exchangeUid: '   ' })).rejects.toThrow(
      /exchangeUid/,
    );
  });

  it('refuses to subscribe the same user to the same strategy twice', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    await makeConnection(user._id, bot._id);

    await expect(makeConnection(user._id, bot._id)).rejects.toThrow(/E11000/);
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
      price: '45000.5',
      dedupeKey: 'bot-1:buy:1700000000',
    });

    expect(signal.status).toBe('pending');
    expect(signal.attempts).toBe(0);
  });

  it('rejects a replayed alert with the same fingerprint', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const dedupeKey = 'bot-1:buy:1700000000';

    await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      price: '45000.5',
      dedupeKey,
    });

    await expect(
      SignalModel.create({
        botId: bot._id,
        action: 'buy',
        symbol: 'BTCUSDT',
        price: '45000.5',
        dedupeKey,
      }),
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
      ...orderContextFixture(),
      exchange: 'binance',
      symbol: 'BTCUSDT',
      side: 'buy',
      clientOrderId,
    });

  it('allows at most one order in flight (`submitted`) per bot, whatever the lock logic does', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const botB = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id);
    const other = await makeConnection(user._id, botB._id);
    const signals = await Promise.all(
      ['s1', 's2', 's3'].map((dedupeKey) =>
        SignalModel.create({
          botId: bot._id,
          action: 'buy',
          symbol: 'BTCUSDT',
          price: '45000.5',
          dedupeKey,
        }),
      ),
    );
    const [s1, s2, s3] = signals as [(typeof signals)[0], (typeof signals)[0], (typeof signals)[0]];

    const first = await makeOrder(s1._id, connection._id, user._id, 'c-1');
    await OrderModel.updateOne({ _id: first._id }, { status: 'submitted' });
    // Waiting orders of the same bot are fine: only the one in flight is unique.
    const second = await makeOrder(s2._id, connection._id, user._id, 'c-2');
    const third = await makeOrder(s3._id, connection._id, user._id, 'c-3');

    await expect(
      OrderModel.updateOne({ _id: second._id }, { status: 'submitted' }),
    ).rejects.toThrow(/duplicate key/i);

    // Another bot has its own, and a finished order frees the place.
    const otherOrder = await makeOrder(s1._id, other._id, user._id, 'c-4');
    await OrderModel.updateOne({ _id: otherOrder._id }, { status: 'submitted' });
    await OrderModel.updateOne({ _id: first._id }, { status: 'filled' });
    await OrderModel.updateOne({ _id: second._id }, { status: 'submitted' });
    await expect(OrderModel.updateOne({ _id: third._id }, { status: 'submitted' })).rejects.toThrow(
      /duplicate key/i,
    );
  });

  it('keeps an order that is made late behind the signals that came before it (the order of a bot is the order of its signals)', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id);
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      price: '1',
      dedupeKey: 'late',
    });
    const earlier = new Date('2026-01-01T10:00:00Z');
    const later = new Date('2026-01-01T10:05:00Z');
    const laterOrder = await makeOrder(signal._id, connection._id, user._id, 'late-1');
    await OrderModel.updateOne({ _id: laterOrder._id }, { signalReceivedAt: later });
    const otherSignal = await SignalModel.create({
      botId: bot._id,
      action: 'sell',
      symbol: 'BTCUSDT',
      price: '1',
      dedupeKey: 'late-2',
    });
    const earlierOrder = await makeOrder(otherSignal._id, connection._id, user._id, 'late-2');
    await OrderModel.updateOne({ _id: earlierOrder._id }, { signalReceivedAt: earlier });

    const head = await OrderModel.findOne({
      connectionId: connection._id,
      status: { $in: ['pending', 'submitted'] },
    }).sort({ signalReceivedAt: 1, signalId: 1 });

    // Made second, but its signal came first: it is the head.
    expect(head?._id.toString()).toBe(earlierOrder._id.toString());
  });

  it('allows exactly one order per signal per connection', async () => {
    // The database-level guarantee against double-trading one person.
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const connection = await makeConnection(user._id, bot._id);
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      price: '45000.5',
      dedupeKey: 'k1',
    });

    await makeOrder(signal._id, connection._id, user._id, 'client-1');

    await expect(makeOrder(signal._id, connection._id, user._id, 'client-2')).rejects.toThrow();
  });

  it('enforces a globally unique client order id', async () => {
    const user = await makeUser();
    const bot = await makeBot(user._id);
    const botB = await makeBot(user._id);

    const connectionA = await makeConnection(user._id, bot._id);
    const connectionB = await makeConnection(user._id, botB._id);
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      price: '45000.5',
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
    const connection = await makeConnection(user._id, bot._id);
    const signal = await SignalModel.create({
      botId: bot._id,
      action: 'buy',
      symbol: 'BTCUSDT',
      price: '45000.5',
      dedupeKey: 'k3',
    });

    const order = await OrderModel.create({
      signalId: signal._id,
      connectionId: connection._id,
      userId: user._id,
      ...orderContextFixture(),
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
