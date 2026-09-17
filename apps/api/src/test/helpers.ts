import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { parseEnv, type Env } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
// Registers every model so `syncIndexes()` builds the real unique constraints.
import '../platform/db/models.js';

/** A complete, valid environment for tests. Override any single value per test. */
export const createTestEnv = (overrides: Record<string, string> = {}): Env =>
  parseEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    CORS_ORIGINS: 'http://localhost:5173',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/unused-in-tests',
    ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
    JWT_SECRET: 'test-only-jwt-secret-that-is-at-least-32-chars-long',
    WEB_APP_URL: 'http://localhost:5173',
    ...overrides,
  });

export const createTestLogger = (env: Env) => createLogger(env);

/**
 * Boot a real in-memory MongoDB for the test file, with indexes built, and
 * wipe every collection between tests. Call once at the top of a describe block.
 */
export const useMemoryMongo = (): void => {
  let server: MongoMemoryServer;

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    await mongoose.connect(server.getUri());
    await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  }, 180_000);

  afterEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await server.stop();
  });
};
