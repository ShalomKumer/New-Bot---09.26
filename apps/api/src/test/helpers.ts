import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { type Types } from 'mongoose';
import { afterAll, afterEach, beforeAll, expect, vi } from 'vitest';
import {
  CURRENT_LEGAL_VERSIONS,
  type ExchangeId,
  type ExchangeNetwork,
  type LegalAcceptance,
} from '@app/shared';
import { parseEnv, type Env } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { createLetterMailer } from '../platform/mail/letter/letter-mailer.js';
import { createMemoryMailer } from '../platform/mail/mailer.js';
// Registers every model so `syncIndexes()` builds the real unique constraints.
import '../platform/db/models.js';
import { AuditLogModel } from '../modules/audit/audit-log.model.js';
import { UserModel } from '../modules/users/user.model.js';
import { createTwoFactorService } from '../modules/auth/two-factor/two-factor.service.js';
import {
  generateTotpSecret,
  totpCodeForStep,
  totpStepAt,
} from '../modules/auth/two-factor/totp.js';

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

/** The logger of a test environment, built from `createTestEnv`'s settings. */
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

let fixtureAccountCount = 0;

/**
 * A valid sub-account to embed in a connection a test writes straight to the database. Each call
 * is a different sub-account (its own uid), as the unique index requires. The "encrypted" values
 * are placeholders: nothing in a test that uses this ever decrypts them.
 */
export const connectionAccountFixture = (overrides: Record<string, unknown> = {}) => {
  fixtureAccountCount += 1;
  const placeholder = { v: 1, iv: 'aXY=', ciphertext: 'Y3Q=', tag: 'dGFn' };
  return {
    exchange: 'binance' as ExchangeId,
    network: 'testnet' as ExchangeNetwork,
    label: 'BTC sub-account',
    subAccountRef: `sub-${fixtureAccountCount}`,
    exchangeUid: `fixture-uid-${fixtureAccountCount}`,
    apiKeyEncrypted: placeholder,
    apiSecretEncrypted: placeholder,
    permissions: { canTrade: true, canWithdraw: false },
    ...overrides,
  };
};

/**
 * What ties an audit lookup to the test that made it: the actor, or - for an event that has none,
 * such as a sign-in with an unknown address - a `createdAt` later than something the test did first.
 */
export type AuditScope =
  { actorUserId: Types.ObjectId | string } | { createdAt: { $gt: Date } | { $gte: Date } };

/**
 * The audit log is written fire-and-forget, so a test that reads it straight after the response
 * can beat the write - which happens under load. These wait until the expected entries have landed.
 *
 * The same write can also land late in the other direction: after the test that caused it has ended
 * and the collections were cleaned. Such an entry looks like the next test's own, so a filter that
 * names only the action and outcome can match it. `waitForAuditCount` therefore does not compile
 * without an `AuditScope`.
 */
export const waitForAuditCount = (
  filter: Record<string, unknown> & AuditScope,
  count: number,
): Promise<void> =>
  vi.waitFor(async () => {
    expect(await AuditLogModel.countDocuments(filter)).toBe(count);
  });

/**
 * Stands in for guesses that are in flight: the next `findOneAndUpdate` on users - the claim of a
 * password attempt - finds the account locked, although the request read it as unlocked a moment
 * before. Needs `vi.restoreAllMocks()` after the test. It counts on the claim being the first
 * `findOneAndUpdate` on users in the request, and on it calling `.select(...)` on the result: if
 * either changes, the test using it fails loudly rather than passing falsely.
 */
export const lockAccountBeforeNextClaim = (email: string): void => {
  const original = UserModel.findOneAndUpdate.bind(UserModel) as unknown as (
    ...args: unknown[]
  ) => {
    select: (...fields: unknown[]) => Promise<unknown>;
  };
  vi.spyOn(UserModel, 'findOneAndUpdate').mockImplementationOnce(((...args: unknown[]) => ({
    select: async (...fields: unknown[]) => {
      await UserModel.updateOne(
        { email },
        { $set: { lockedUntil: new Date(Date.now() + 60_000) } },
      );
      return original(...args).select(...fields);
    },
  })) as never);
};

/**
 * Lets a test choose when a lookup of a user returns, to force the order in which requests that run
 * at the same time meet the database. `hook` gets the field the lookup is by (the only key of its
 * filter, or '' for any other shape) and a function that performs it; it returns a promise to take
 * the lookup over, or `undefined` to let it run as it is. A lookup taken over is a plain promise, not
 * a query: hook only lookups whose caller awaits them as they are (no `.select`, `.lean`, `.exec`).
 * Needs `vi.restoreAllMocks()` after the test.
 */
export const interceptUserLookups = (
  hook: (field: string, perform: () => Promise<unknown>) => Promise<unknown> | undefined,
): void => {
  const original = UserModel.findOne.bind(UserModel) as unknown as (
    ...args: unknown[]
  ) => PromiseLike<unknown>;
  vi.spyOn(UserModel, 'findOne').mockImplementation(((
    filter: Record<string, unknown> | undefined,
    ...rest: unknown[]
  ) => {
    const keys = Object.keys(filter ?? {});
    const perform = async () => original(filter, ...rest);
    return hook(keys.length === 1 ? keys[0]! : '', perform) ?? original(filter, ...rest);
  }) as never);
};

/**
 * Opens once `count` callers have reached it; one that comes after it opened goes straight through.
 * If the others have not come `timeoutMs` after the first, it fails the ones waiting instead of
 * leaving their requests hanging past the test.
 */
export const gate = (count: number, timeoutMs = 3_000): (() => Promise<void>) => {
  let arrived = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let open!: () => void;
  let fail!: (error: Error) => void;
  const opened = new Promise<void>((resolve, reject) => {
    open = resolve;
    fail = reject;
  });
  return async () => {
    arrived += 1;
    if (arrived === count) {
      clearTimeout(timer);
      open();
    } else if (arrived === 1) {
      timer = setTimeout(
        () => fail(new Error(`gate: ${String(arrived)} of ${String(count)} callers arrived`)),
        timeoutMs,
      );
    }
    await opened;
  };
};

/** Waits until an audit entry matching the filter exists (the request does not wait for its own audit write) and returns it. */
export const waitForAuditEntry = (filter: Record<string, unknown>) =>
  vi.waitFor(async () => {
    const entry = await AuditLogModel.findOne(filter);
    expect(entry).not.toBeNull();
    return entry!;
  });

/**
 * Leaves an account the way turning two-factor on does: the secret sealed under the test key, the
 * flag set. Returns the base32 secret - what the authenticator app would hold. Admin routes need
 * this, since an admin without two-factor is refused.
 */
export const enableTwoFactorFor = async (
  userId: Types.ObjectId | string,
  env: Env = createTestEnv(),
): Promise<string> => {
  const secret = generateTotpSecret();
  await UserModel.updateOne(
    { _id: userId },
    {
      $set: {
        twoFactorEnabled: true,
        twoFactorSecret: twoFactorServiceFor(env).seal(userId, secret),
      },
    },
  );
  return secret;
};

/** A two-factor service for tests that only seal and hash: its mail goes nowhere. */
const twoFactorServiceFor = (env: Env) =>
  createTwoFactorService({
    env,
    logger: createLogger(env),
    mailer: createLetterMailer({ mailer: createMemoryMailer(), webAppUrl: env.WEB_APP_URL }),
  });

/** Gives an account a fresh set of backup codes, stored the way the product stores them. Returns the codes. */
export const giveBackupCodesTo = async (
  userId: Types.ObjectId | string,
  env: Env = createTestEnv(),
): Promise<string[]> => {
  const { codes, hashes } = twoFactorServiceFor(env).newBackupCodes(userId);
  await UserModel.updateOne({ _id: userId }, { $set: { twoFactorBackupCodes: hashes } });
  return codes;
};

/** The code the app shows now (or `stepsAway` time steps from now). */
export const totpNow = (secret: string, stepsAway = 0): string =>
  totpCodeForStep(secret, totpStepAt(Date.now()) + stepsAway);

/** Forgets which codes were used, so a test can present a code of the same step again as "new". */
export const forgetUsedCodes = async (userId: Types.ObjectId | string): Promise<void> => {
  await UserModel.updateOne(
    { _id: userId },
    {
      $unset: { twoFactorLastStep: 1, twoFactorLockedUntil: 1 },
      $set: { twoFactorFailedCount: 0 },
    },
  );
};

/** The terms and privacy versions in force: what a registration body carries once the box is ticked. */
export const ACCEPTED_LEGAL: LegalAcceptance = {
  terms: CURRENT_LEGAL_VERSIONS.terms,
  privacy: CURRENT_LEGAL_VERSIONS.privacy,
};

/** The risk disclosure version in force: what starting a bot carries once its box is ticked. */
export const RISK_ACCEPTED: string = CURRENT_LEGAL_VERSIONS.risk;

/** What an account that accepted the documents in force remembers, for a test that writes users straight to the database. */
export const acceptedLegalFlags = () => ({
  termsVersion: CURRENT_LEGAL_VERSIONS.terms,
  privacyVersion: CURRENT_LEGAL_VERSIONS.privacy,
});
