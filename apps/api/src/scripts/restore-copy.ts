import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { BackupError } from '../modules/backup/backup.errors.js';
import { NOT_RESTORED } from '../modules/backup/restore/not-restored.js';
import { parseRestoreArgs } from '../modules/backup/restore/parse-restore-args.js';
import { identityFromFileText } from '../modules/backup/restore/read-identity.js';
import { runRestore } from '../modules/backup/restore/run-restore.js';
import { connectToDatabase, disconnectFromDatabase } from '../platform/db/connection.js';
import { parseEnv } from '../platform/env.js';
import { createLogger } from '../platform/logger.js';

/**
 * Loads a sealed copy of the database (docs/database.md, "Restoring a copy") into an EMPTY database, on the owner's machine:
 *
 *   MONGODB_URI='<the empty database>' pnpm backup:restore -- --copy <copy.jsonl.gz.age> --identity <age key file>
 *
 * The copy is downloaded from the bucket by the owner (the server's key cannot read it) and opened with the owner's PRIVATE key, whose file
 * path is the argument - the key is never text on the command line. A database that holds anything is refused. Prints numbers and names of
 * collections only. Then: `pnpm db:indexes`, then `pnpm restore:check`, against the same database.
 *
 * Exit code 0: loaded. 1: stopped, with the reason by code and nothing from the copy.
 */
const main = async (): Promise<number> => {
  const args = parseRestoreArgs(process.argv.slice(2));
  const env = parseEnv(process.env);
  const logger = createLogger({ ...env, LOG_LEVEL: 'silent' });
  const sealed = new Uint8Array(await readFile(args.copyPath));
  const identity = identityFromFileText(await readFile(args.identityPath, 'utf8'));

  // Production's connection settings whatever NODE_ENV is: the driver must not create collections or build indexes on its own here.
  await connectToDatabase({ env: { ...env, NODE_ENV: 'production' }, logger });
  try {
    const db = mongoose.connection.db;
    if (db === undefined) throw new Error('Not connected to MongoDB');
    console.warn(`Loading into the database "${db.databaseName}"...`);
    const run = await runRestore({ sealed, identity, db });

    console.warn(
      `The copy was made at ${run.header.createdAt} from the database "${run.header.database}".`,
    );
    console.warn('Documents loaded per collection:');
    for (const [name, count] of Object.entries(run.loaded))
      console.warn(`  ${name}: ${String(count)}`);
    const left = Object.entries(run.left);
    if (left.length > 0) {
      console.warn('Left out on purpose (sign-ins and single-use links; everyone signs in again):');
      for (const [name, count] of left) console.warn(`  ${name}: ${String(count)}`);
    }
    console.warn(
      `\n${String(Object.keys(NOT_RESTORED).length)} kinds of sign-in and single-use link are never restored: everyone signs in again.`,
    );
    console.warn('\nNext: pnpm db:indexes, then pnpm restore:check, against this database.');
    return 0;
  } finally {
    await disconnectFromDatabase();
  }
};

main()
  .then((code) => process.exit(code))
  .catch((error: unknown) => {
    // A code and a fixed sentence: never a line of the copy, never the key.
    console.error(
      error instanceof BackupError ? `${error.code}: ${error.message}` : 'The restore stopped.',
    );
    process.exit(1);
  });
