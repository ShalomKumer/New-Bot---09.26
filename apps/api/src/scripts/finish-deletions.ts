import 'dotenv/config';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { loadEncryptionKey } from '../platform/crypto/secret-box.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { UserModel } from '../modules/users/user.model.js';
import { closeAccount } from '../modules/account/delete-account/account-erasure.js';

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

  const closing = await UserModel.find({ status: 'closing' }).select('email');
  for (const user of closing) {
    await closeAccount({ userId: user._id, email: user.email, encryptionKey, now: new Date() });
    console.warn(`Finished deleting account ${user._id.toString()}.`);
  }
  console.warn(
    closing.length === 0
      ? 'No account is waiting to be deleted.'
      : `Finished ${String(closing.length)} deletion(s). The goodbye mail is not re-sent.`,
  );

  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
