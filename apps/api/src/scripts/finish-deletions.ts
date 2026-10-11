import 'dotenv/config';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { loadEncryptionKey } from '../platform/crypto/secret-box.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { finishClosingAccounts } from '../modules/account/delete-account/account-erasure.js';

/**
 * Finishes the deletion of every account that was claimed (`closing`) and not erased - a request that was
 * cut off between the claim and the end. Such an account can do nothing; this only completes what it began.
 * Safe to run any number of times: every step of the erasure is.
 *
 *   pnpm admin:finish-deletions
 */
const main = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });
  const encryptionKey = loadEncryptionKey(env.ENCRYPTION_KEY);

  await connectToDatabase({ env, logger });

  const { finished, failed } = await finishClosingAccounts(encryptionKey, new Date());
  for (const id of finished) console.warn(`Finished deleting account ${id.toString()}.`);
  for (const { userId, error } of failed) {
    console.error(
      `Could not finish account ${userId.toString()}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  console.warn(
    finished.length === 0 && failed.length === 0
      ? 'No account is waiting to be deleted.'
      : `Finished ${String(finished.length)} deletion(s), ${String(failed.length)} could not be finished. The goodbye mail is not re-sent.`,
  );

  await disconnectFromDatabase();
  if (failed.length > 0) process.exit(1);
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
