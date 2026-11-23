import { Types } from 'mongoose';
import type { OrderSide } from '@app/shared';
import { BotModel, ConnectionModel, SignalModel, UserModel } from '../platform/db/models.js';
import { connectionAccountFixture } from './helpers.js';

/**
 * The fields every order carries about its signal and its account (all required: the worker needs them to run the order).
 * For a test that writes an Order straight to the database; a test of the worker makes its orders through the fan-out instead.
 */
export const orderContextFixture = (overrides: Record<string, unknown> = {}) => ({
  strategyId: new Types.ObjectId(),
  signalReceivedAt: new Date('2026-01-01T10:00:00Z'),
  notAfter: new Date('2026-01-01T10:10:00Z'),
  accountExchangeUid: 'fixture-uid',
  accountLabel: 'BTC sub-account',
  ...overrides,
});

let counter = 0;
const next = (): number => {
  counter += 1;
  return counter;
};

const sealed = () => ({ v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' });

/** A person with an account in good standing. Pass `status: 'suspended'` or `'closing'` for the others. */
export const seedUser = (overrides: Record<string, unknown> = {}) =>
  UserModel.create({
    email: `engine-user-${String(next())}@example.com`,
    displayName: 'Engine Test',
    passwordHash: 'argon2id$fake',
    ...overrides,
  });

/** A strategy that is on and trades BTCUSDT. */
export const seedStrategy = (overrides: Record<string, unknown> = {}) =>
  BotModel.create({
    key: `strategy-${String(next())}`,
    name: 'BTC daily',
    symbol: 'BTCUSDT',
    timeframe: '1D',
    status: 'active',
    createdBy: new Types.ObjectId(),
    webhookSecretEncrypted: sealed(),
    ...overrides,
  });

/**
 * A person's bot on a strategy: automatic, on, on a usable sub-account of its own. `account` overrides that account's fields;
 * `createdAt` (a test that needs a bot older or younger than a signal) is written after the insert, since timestamps set it.
 */
export const seedBot = async ({
  userId,
  strategyId,
  account = {},
  createdAt,
  ...overrides
}: {
  userId: Types.ObjectId;
  strategyId: Types.ObjectId;
  account?: Record<string, unknown>;
  createdAt?: Date;
} & Record<string, unknown>) => {
  const connection = await ConnectionModel.create({
    userId,
    botId: strategyId,
    mode: 'auto',
    status: 'active',
    account: connectionAccountFixture({ isUsable: true, ...account }),
    ...overrides,
  });
  if (createdAt !== undefined) {
    await ConnectionModel.collection.updateOne({ _id: connection._id }, { $set: { createdAt } });
  }
  return connection;
};

/** A signal of a strategy, received at `receivedAt` (default: a minute ago). */
export const seedSignal = (
  strategyId: Types.ObjectId,
  {
    action = 'buy',
    receivedAt = new Date(Date.now() - 60_000),
    ...overrides
  }: { action?: OrderSide; receivedAt?: Date } & Record<string, unknown> = {},
) =>
  SignalModel.create({
    botId: strategyId,
    action,
    symbol: 'BTCUSDT',
    price: '45000.5',
    dedupeKey: `${strategyId.toString()}:${action}:${String(next())}`,
    receivedAt,
    ...overrides,
  });
