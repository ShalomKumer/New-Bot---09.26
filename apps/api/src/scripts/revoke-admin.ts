import 'dotenv/config';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { revokeAdmin } from '../modules/users/admin-role/revoke-admin.js';

/**
 * The other half of `pnpm admin:grant`: turns an admin back into a person. Nothing in the product can do it, on purpose, and it refuses
 * to take the role from the last admin who can act (an active one with two-factor on). Run against the same MONGODB_URI the target
 * environment uses.
 *
 *   pnpm admin:revoke <email>
 */
const main = async (): Promise<void> => {
  const email = process.argv[2]?.trim().toLowerCase();
  if (email === undefined || email.length === 0) {
    throw new Error('Usage: pnpm admin:revoke <email>');
  }

  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  await connectToDatabase({ env, logger });

  const outcome = await revokeAdmin(email);
  switch (outcome.kind) {
    case 'revoked':
      console.warn(`${email} is now a person again, no longer an admin.`);
      break;
    case 'not_found':
      throw new Error(`No account found for ${email}`);
    case 'not_admin':
      console.warn(`${email} is not an admin; nothing was changed.`);
      break;
    case 'last_admin':
      throw new Error(
        `${email} is the last admin who can act (active, with two-factor on): nothing was changed. Make another account an admin first with admin:grant, and have it turn on two-factor.`,
      );
  }

  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
