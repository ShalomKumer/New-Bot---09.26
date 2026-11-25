import { Types } from 'mongoose';
import {
  PROPOSAL_EXPIRES_AFTER_MS,
  PROPOSAL_WARN_AFTER_MS,
  type ExchangeId,
  type ExchangeNetwork,
  type OrderSide,
} from '@app/shared';
import {
  BotModel,
  ConnectionModel,
  ProposalModel,
  SignalModel,
  UserModel,
} from '../platform/db/models.js';
import { loadEncryptionKey } from '../platform/crypto/secret-box.js';
import { encryptCredentials } from '../modules/connections/exchange-key.js';
import { connectionAccountFixture, createTestEnv } from './helpers.js';

/** The key and secret every seeded bot holds, sealed for real: a test can check that the worker opened and used exactly these. */
export const TEST_CREDENTIALS = {
  apiKey: 'TEST-API-KEY-1234',
  apiSecret: 'TEST-API-SECRET-5678',
} as const;

/** The key the test environment seals secrets with (the worker is given the same one). */
export const testEncryptionKey = (): Buffer => loadEncryptionKey(createTestEnv().ENCRYPTION_KEY);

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
  network: 'testnet' as ExchangeNetwork,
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
  // The id first: what a key is sealed for is the bot that holds it.
  const _id = new Types.ObjectId();
  const connection = await ConnectionModel.create({
    _id,
    userId,
    botId: strategyId,
    mode: 'auto',
    status: 'active',
    account: connectionAccountFixture({
      isUsable: true,
      ...encryptCredentials(testEncryptionKey(), _id.toString(), TEST_CREDENTIALS),
      ...account,
    }),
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

/**
 * A proposal written straight to the database, for the bot and the signal it is about: the warning and the cap counted from the signal like the
 * worker does. `overrides` set any field (a state, a time); the account is the bot's own, as it is at this moment.
 */
export const seedProposal = (
  connection: {
    _id: Types.ObjectId;
    userId: Types.ObjectId;
    botId: Types.ObjectId;
    account: { exchange: ExchangeId; network: ExchangeNetwork; exchangeUid: string; label: string };
  },
  signal: {
    _id: Types.ObjectId;
    action: OrderSide;
    symbol: string;
    price: string;
    receivedAt: Date;
  },
  overrides: Record<string, unknown> = {},
) =>
  ProposalModel.create({
    signalId: signal._id,
    connectionId: connection._id,
    userId: connection.userId,
    strategyId: connection.botId,
    exchange: connection.account.exchange,
    network: connection.account.network,
    symbol: signal.symbol,
    side: signal.action,
    price: signal.price,
    accountExchangeUid: connection.account.exchangeUid,
    accountLabel: connection.account.label,
    signalReceivedAt: signal.receivedAt,
    warnAt: new Date(signal.receivedAt.getTime() + PROPOSAL_WARN_AFTER_MS),
    expiresAt: new Date(signal.receivedAt.getTime() + PROPOSAL_EXPIRES_AFTER_MS),
    ...overrides,
  });
