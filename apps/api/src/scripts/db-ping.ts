import 'dotenv/config';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import {
  connectToDatabase,
  disconnectFromDatabase,
  pingDatabase,
} from '../platform/db/connection.js';

/**
 * Verify that MONGODB_URI actually reaches a working database.
 *
 * Run this first after pointing the app at a new cluster - it turns a vague
 * "the app won't start" into a specific, fixable message.
 */

/** Hide the credentials before a connection string is ever printed. */
const maskUri = (uri: string): string => uri.replace(/\/\/[^@]*@/, '//<credentials>@');

/** Translate the driver's errors into the thing you actually need to change. */
const explain = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);

  if (/IP that isn't whitelisted|not allowed to access|ECONNREFUSED/i.test(message)) {
    return [
      'The server refused the connection.',
      'If this is MongoDB Atlas: open Network Access and add your current IP address.',
      'If this is a local MongoDB: make sure the mongod service is running.',
    ].join('\n  ');
  }
  if (/bad auth|Authentication failed/i.test(message)) {
    return [
      'The database rejected the username or password.',
      'Check the database user in Atlas, and remember that a password with special',
      'characters must be percent-encoded inside the connection string.',
    ].join('\n  ');
  }
  if (/ENOTFOUND|querySrv/i.test(message)) {
    return [
      'The cluster hostname could not be resolved.',
      'Copy the connection string again from Atlas - the cluster name is likely wrong.',
    ].join('\n  ');
  }
  if (/timed out|ETIMEDOUT|ServerSelectionTimeout/i.test(message)) {
    return [
      'Timed out reaching the server.',
      'Usually a firewall, a VPN, or a missing IP allowlist entry in Atlas.',
    ].join('\n  ');
  }
  return message;
};

/** Connects, pings, says so and disconnects; the address it prints is masked. */
const main = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  console.warn(`Connecting to: ${maskUri(env.MONGODB_URI)}`);

  await connectToDatabase({ env, logger });
  await pingDatabase();

  console.warn('Connection OK - the database answered.');

  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\nConnection FAILED.\n  ${explain(error)}\n`);
    process.exit(1);
  });
