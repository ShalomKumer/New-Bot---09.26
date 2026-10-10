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

  const finished = await finishClosingAccounts(encryptionKey, new Date(), (userId) => {
    console.warn(`Finished deleting account ${userId.toString()}.`);
  });
  console.warn(
    finished === 0
      ? 'No account is waiting to be deleted.'
      : `Finished ${String(finished)} deletion(s). The goodbye mail is not re-sent.`,
  );

  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
