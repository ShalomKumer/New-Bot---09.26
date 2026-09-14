import mongoose from 'mongoose';
import type { Env } from '../env.js';
import type { Logger } from '../logger.js';

export interface DatabaseOptions {
  readonly env: Env;
  readonly logger: Logger;
}

/**
 * Open the MongoDB connection.
 *
 * `autoIndex` is deliberately off in production: building indexes implicitly on
 * boot can lock a busy collection at the worst possible moment. In development
 * and test we let Mongoose create them so the unique constraints that protect
 * real money are always active without a manual step.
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

  logger.info('MongoDB connected');
};

export const disconnectFromDatabase = async (): Promise<void> => {
  await mongoose.disconnect();
};

/**
 * Create every index declared on the registered models.
 * Run explicitly (deploy step or `pnpm db:indexes`) rather than on boot, so
 * production controls exactly when index builds happen.
 */
export const syncIndexes = async (): Promise<void> => {
  await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
};
