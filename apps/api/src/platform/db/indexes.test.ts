import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Types } from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../logger.js';
import { TEST_BACKUP_SETTINGS } from '../../test/backup-env.js';
import { createTestEnv } from '../../test/helpers.js';
import { NetworkMissingError } from './backfill-network.js';
import { connectToDatabase, disconnectFromDatabase } from './connection.js';
import { ConnectionModel, OrderModel, ProposalModel } from './models.js';
import {
  MissingIndexesError,
  assertIndexes,
  assertIndexesAtBoot,
  describeIndexes,
  indexDifferences,
  prepareDatabase,
} from './indexes.js';

/**
 * A deployment's first start: the database is EMPTY, no collection exists, and production keeps `autoCreate` and `autoIndex` off
 * (`connectToDatabase`). These tests connect the way production does, so what they show is what the deploy step meets.
 */
let server: MongoMemoryServer;
const warnings: string[] = [];
const logger = createLogger(createTestEnv({ LOG_LEVEL: 'warn' }), {
  write: (chunk: string) => {
    warnings.push(chunk);
  },
});

const productionEnv = (uri: string) =>
  createTestEnv({
    NODE_ENV: 'production',
    MONGODB_URI: uri,
    CORS_ORIGINS: 'https://example.test',
    WEB_APP_URL: 'https://example.test',
    TRADINGVIEW_WEBHOOK_IPS: '52.89.214.238',
    TRUST_PROXY_HOPS: '1',
    MAIL_FROM: 'no-reply@example.test',
    SES_REGION: 'eu-central-1',
    SES_ACCESS_KEY_ID: 'AKIAIOSFODNN7EXAMPLE',
    SES_SECRET_ACCESS_KEY: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
    // Cloudflare's published dummy pair for Turnstile: production asks for the bot check, and these open nothing.
    TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    ...TEST_BACKUP_SETTINGS,
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
    GOOGLE_REDIRECT_URI: 'https://example.test/api/auth/google/callback',
  });

beforeAll(async () => {
  server = await MongoMemoryServer.create();
  await connectToDatabase({ env: productionEnv(server.getUri('indexes-test')), logger });
}, 180_000);

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  warnings.length = 0;
});

afterAll(async () => {
  await disconnectFromDatabase();
  await server.stop();
});

const namesOf = (differences: readonly { readonly model: string }[]): string[] =>
  differences.map((difference) => difference.model);

describe('the indexes of a database that was never prepared', () => {
  it('lists the indexes the models declare and the database does not have, model by model', async () => {
    const differences = await indexDifferences();

    expect(namesOf(differences)).toContain('Signal');
    const signal = differences.find((difference) => difference.model === 'Signal');
    // The unique key that makes a replayed alert write once is among what is missing.
    expect(signal?.missing.some((index) => index.includes('dedupeKey'))).toBe(true);
    expect(signal?.extra).toEqual([]);
  });

  it('refuses to start: a missing index means the money rules are not enforced', async () => {
    await expect(assertIndexes(logger)).rejects.toBeInstanceOf(MissingIndexesError);
    await expect(assertIndexes(logger)).rejects.toThrow(/Signal/);
  });

  it('lists what exists without failing on a model whose collection was never made', async () => {
    // The first deployment's crash: the report asked a model with no collection for its indexes and got NamespaceNotFound.
    await expect(describeIndexes()).resolves.toEqual(expect.arrayContaining(['TimeframeList:']));
  });

  it('is only checked in production: development builds its indexes itself, so a check there would race it', async () => {
    await expect(assertIndexesAtBoot({ env: createTestEnv(), logger })).resolves.toBeUndefined();
    await expect(
      assertIndexesAtBoot({ env: productionEnv(server.getUri('indexes-test')), logger }),
    ).rejects.toBeInstanceOf(MissingIndexesError);
  });
});

describe('preparing the database (the deploy step, `pnpm db:indexes`)', () => {
  it('makes every index, so nothing differs and the start is allowed', async () => {
    await prepareDatabase();

    await expect(indexDifferences()).resolves.toEqual([]);
    await expect(assertIndexes(logger)).resolves.toBeUndefined();
  });

  it('lists every model afterwards, the unique indexes marked, and does not stop at one that has no collection', async () => {
    await prepareDatabase();

    const lines = await describeIndexes();

    expect(lines).toContain('Signal:');
    expect(lines.some((line) => line.includes('dedupeKey') && line.includes('UNIQUE'))).toBe(true);
    expect(lines).toContain('TimeframeList:');
  });

  it('can be run again: the second run changes nothing and fails on nothing', async () => {
    await prepareDatabase();
    await prepareDatabase();

    await expect(indexDifferences()).resolves.toEqual([]);
  });
});

describe('a database that drifted after it was prepared', () => {
  it('refuses to start when one index was dropped, and names the model', async () => {
    await prepareDatabase();
    await mongoose.connection.collection('signals').dropIndex('dedupeKey_1');

    const error = await assertIndexes(logger).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MissingIndexesError);
    expect((error as Error).message).toContain('Signal');
    expect((error as Error).message).toContain('dedupeKey');
  });

  it('starts, and says so in the log, when an index exists that no model declares: that one drops nothing', async () => {
    await prepareDatabase();
    await mongoose.connection.collection('signals').createIndex({ somethingOld: 1 });

    await expect(assertIndexes(logger)).resolves.toBeUndefined();

    const written = warnings.join('');
    expect(written).toContain('Signal');
    expect(written).toContain('somethingOld');
    // Dropping stays the deploy step's decision, never the boot's.
    const indexes = await mongoose.connection.collection('signals').indexes();
    expect(indexes.some((index) => 'somethingOld' in index.key)).toBe(true);
  });

  it('never writes a value from the database - only the names of models and of indexes', async () => {
    await prepareDatabase();
    await mongoose.connection.collection('signals').dropIndex('dedupeKey_1');

    const error = await assertIndexes(logger).catch((caught: unknown) => caught);

    expect((error as Error).message).not.toMatch(/mongodb|indexes-test|127\.0\.0\.1/);
  });
});

describe('rows from before the network was named on them', () => {
  /** What an earlier deploy left: written below the models, so nothing of a default is in them. No row says which network it is on. */
  const writeOldRows = async (uid = 'old-uid') => {
    await ConnectionModel.collection.insertOne({
      userId: new Types.ObjectId(),
      botId: new Types.ObjectId(),
      status: 'active',
      account: { exchange: 'binance', exchangeUid: uid, label: 'old', subAccountRef: 'old' },
    });
    await OrderModel.collection.insertOne({
      signalId: new Types.ObjectId(),
      connectionId: new Types.ObjectId(),
      status: 'filled',
      exchange: 'binance',
    });
    await ProposalModel.collection.insertOne({
      signalId: new Types.ObjectId(),
      connectionId: new Types.ObjectId(),
      state: 'waiting',
      exchange: 'binance',
    });
  };

  /** The indexes alone, with no backfill: what a deploy that forgot the step would have left. */
  const syncIndexesOnly = () =>
    Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

  it('stop the server and the worker from starting, naming where they are - a bot with no network would read as moved and every order of it would be skipped', async () => {
    await writeOldRows();
    await syncIndexesOnly();

    const error = await assertIndexesAtBoot({
      env: productionEnv('mongodb://unused'),
      logger,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(NetworkMissingError);
    expect((error as NetworkMissingError).collections).toEqual([
      'connections',
      'orders',
      'proposals',
    ]);
    expect((error as Error).message).toContain('db:indexes');
  });

  it('are given the testnet by the deploy step, which says how many, and the next start accepts them', async () => {
    await writeOldRows();

    const written = await prepareDatabase();

    expect(written).toEqual({ connections: 1, orders: 1, proposals: 1 });
    // Read below the models too: what the index sees is what is stored, never a default.
    expect((await ConnectionModel.collection.findOne({}))?.account.network).toBe('testnet');
    expect((await OrderModel.collection.findOne({}))?.network).toBe('testnet');
    expect((await ProposalModel.collection.findOne({}))?.network).toBe('testnet');
    await expect(
      assertIndexesAtBoot({ env: productionEnv('mongodb://unused'), logger }),
    ).resolves.toBeUndefined();
    await expect(prepareDatabase()).resolves.toEqual({ connections: 0, orders: 0, proposals: 0 });
  });

  it('are on the same footing as new rows for the unique index: an old bot and a new one on one account are refused, not both kept', async () => {
    await writeOldRows('shared-uid');
    await prepareDatabase();

    await expect(
      ConnectionModel.create({
        userId: new Types.ObjectId(),
        botId: new Types.ObjectId(),
        account: {
          exchange: 'binance',
          network: 'testnet',
          exchangeUid: 'shared-uid',
          label: 'new',
          subAccountRef: 'new',
          apiKeyEncrypted: { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' },
          apiSecretEncrypted: { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' },
          permissions: { canTrade: true, canWithdraw: false },
        },
      }),
    ).rejects.toThrow(/E11000/);
  });

  it('leave a row that already names its network exactly as it is', async () => {
    await ConnectionModel.collection.insertOne({
      userId: new Types.ObjectId(),
      botId: new Types.ObjectId(),
      account: { exchange: 'binance', network: 'mainnet', exchangeUid: 'real' },
    });
    await OrderModel.collection.insertOne({ network: 'mainnet', status: 'filled' });

    const written = await prepareDatabase();

    expect(written).toEqual({ connections: 0, orders: 0, proposals: 0 });
    expect((await ConnectionModel.collection.findOne({}))?.account.network).toBe('mainnet');
    expect((await OrderModel.collection.findOne({}))?.network).toBe('mainnet');
  });

  it('are given nothing on a database that has none, and the check passes', async () => {
    await expect(prepareDatabase()).resolves.toEqual({ connections: 0, orders: 0, proposals: 0 });
    await expect(
      assertIndexesAtBoot({ env: productionEnv('mongodb://unused'), logger }),
    ).resolves.toBeUndefined();
  });
});
