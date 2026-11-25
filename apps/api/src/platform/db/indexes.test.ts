import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../logger.js';
import { createTestEnv } from '../../test/helpers.js';
import { connectToDatabase, disconnectFromDatabase } from './connection.js';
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
