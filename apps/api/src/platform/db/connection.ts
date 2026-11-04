import mongoose from 'mongoose';
import type { Env } from '../env.js';
import type { Logger } from '../logger.js';
// Importing the model registry here guarantees every schema is registered
// before the first query or index sync, whichever entry point connects.
import './models.js';

export interface DatabaseOptions {
  readonly env: Env;
  readonly logger: Logger;
}

/**
 * Open the MongoDB connection.
 *
 * Works unchanged against a local mongod or MongoDB Atlas - the only difference
 * is the URI. `autoIndex` is deliberately off in production: building indexes
 * implicitly on boot can lock a busy collection at the worst possible moment,
 * so production creates them explicitly via `pnpm db:indexes`.
 */
export const connectToDatabase = async ({ env, logger }: DatabaseOptions): Promise<void> => {
  mongoose.set('strictQuery', true);
  // Never let a stray query create a collection implicitly in production.
  mongoose.set('autoCreate', env.NODE_ENV !== 'production');

  mongoose.connection.on('error', (error) => {
    logger.error({ err: error }, 'MongoDB connection error');
  });
  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });
  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB reconnected');
  });

  await mongoose.connect(env.MONGODB_URI, {
    autoIndex: env.NODE_ENV !== 'production',
    // Fail fast instead of hanging a request for 30s when the DB is unreachable.
    serverSelectionTimeoutMS: 5_000,
    // A trading order must not sit in a silent retry loop forever.
    socketTimeoutMS: 20_000,
  });

  logger.info({ database: mongoose.connection.name }, 'MongoDB connected');
};

/** Closes the database connection: the last step of the server's shutdown, of the worker's, and of every script. */
export const disconnectFromDatabase = async (): Promise<void> => {
  await mongoose.disconnect();
};

/**
 * Whether the driver currently has a usable connection.
 * Used by the readiness probe: the API is alive but not ready without a DB.
 */
export const isDatabaseConnected = (): boolean => mongoose.connection.readyState === 1;

/** Round-trip the connection. Throws if the server cannot be reached. */
export const pingDatabase = async (): Promise<void> => {
  const admin = mongoose.connection.db?.admin();
  if (admin === undefined) {
    throw new Error('Not connected to MongoDB');
  }
  await admin.ping();
};

/**
 * Create every index declared on the registered models.
 *
 * Run explicitly (deploy step or `pnpm db:indexes`) rather than on boot, so
 * production controls exactly when index builds happen. These indexes are not
 * cosmetic - the unique ones are what physically prevent double-trading.
 */
export const syncIndexes = async (): Promise<void> => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
};
