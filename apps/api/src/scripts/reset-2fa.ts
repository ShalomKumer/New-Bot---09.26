import 'dotenv/config';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { resetTwoFactor } from '../modules/auth/two-factor/reset-two-factor.js';

/**
 * For an admin who lost the phone with the authenticator app: turns two-factor off for the account
 * and ends every session it has. Nothing in the product can do this for someone else, on purpose.
 * Run against the same MONGODB_URI the target environment uses.
 *
 *   pnpm admin:reset-2fa <email>
 */
const main = async (): Promise<void> => {
  const email = process.argv[2]?.trim().toLowerCase();
  if (email === undefined || email.length === 0) {
    throw new Error('Usage: pnpm admin:reset-2fa <email>');
  }

  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  await connectToDatabase({ env, logger });

  const result = await resetTwoFactor(email);
  if (result === null) {
    throw new Error(`No account found for ${email}`);
  }
  console.warn(
    result.wasOn
      ? `Two-factor is now off for ${email}, and every session of the account has ended.`
      : `Two-factor was already off for ${email}; every session of the account has ended anyway.`,
  );
  console.warn('The account can turn it on again from /account after signing in.');

  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
