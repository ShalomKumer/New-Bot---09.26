import 'dotenv/config';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { UserModel } from '../modules/users/user.model.js';

/**
 * The only way an account becomes an admin today: nothing in the product
 * itself can grant the role, on purpose. Run against the same MONGODB_URI
 * the target environment uses.
 *
 *   pnpm admin:grant <email>
 */
const main = async (): Promise<void> => {
  const email = process.argv[2]?.trim().toLowerCase();
  if (email === undefined || email.length === 0) {
    throw new Error('Usage: pnpm admin:grant <email>');
  }

  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });

  await connectToDatabase({ env, logger });

  const user = await UserModel.findOne({ email });
  if (user === null) {
    throw new Error(`No account found for ${email}`);
  }
  if (user.role === 'admin') {
    console.warn(`${email} is already an admin.`);
  } else {
    await UserModel.updateOne({ _id: user._id }, { $set: { role: 'admin' } });
    console.warn(`${email} is now an admin.`);
  }

  await disconnectFromDatabase();
};

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
