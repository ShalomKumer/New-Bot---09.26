import 'dotenv/config';
import { checkRestore } from '../modules/connections/restore-check.js';
import { loadEncryptionKey } from '../platform/crypto/secret-box.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';

/**
 * Checks a database restored from a backup (docs/deploy.md, "A restore, tried"): what each collection holds, and whether every stored
 * exchange key opens with this deployment's encryption key. Read only; it prints numbers and nothing else.
 *
 *   docker compose run --rm -e MONGODB_URI='<the restored cluster>' api node apps/api/dist/scripts/restore-check.js
 *
 * Exit code 0: every stored key opened. 1: a key did not open (the backup and the key do not belong together, or a row is damaged).
 * 2: there is no key in the database at all, so nothing was proven about the key.
 */
const main = async (): Promise<number> => {
  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });
  await connectToDatabase({ env, logger });
  try {
    const report = await checkRestore({ encryptionKey: loadEncryptionKey(env.ENCRYPTION_KEY) });
    console.warn('Documents per collection:');
    for (const [name, count] of Object.entries(report.counts)) {
      console.warn(`  ${name}: ${String(count)}`);
    }
    const { total, opened, notOpened } = report.keys;
    console.warn(
      `\nExchange keys: ${String(total)} stored, ${String(opened)} opened, ${String(notOpened)} not opened.`,
    );
    if (notOpened > 0) {
      console.error(
        'Some keys do not open: this database and this ENCRYPTION_KEY do not belong together.',
      );
      return 1;
    }
    if (total === 0) {
      console.warn(
        'No key is stored, so nothing was proven about the encryption key: restore a database that has a bot.',
      );
      return 2;
    }
    console.warn('Every stored key opens with this encryption key.');
    return 0;
  } finally {
    await disconnectFromDatabase();
  }
};

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
