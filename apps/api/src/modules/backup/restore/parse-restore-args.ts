import { BackupError } from '../backup.errors.js';

/** What the restore script is asked: the sealed copy to open and the file with the private key. The key itself is never an argument. */
export interface RestoreArgs {
  readonly copyPath: string;
  readonly identityPath: string;
}

const USAGE =
  'Use: pnpm backup:restore -- --copy <the copy, a .age file> --identity <the key file made by age-keygen>';

/**
 * Reads `--copy <path> --identity <path>`. The private key is given as the PATH of a file and never as text, so it is not in the shell's
 * history or in the list of running processes. Anything else, a repeated flag or a missing value is `bad-arguments`.
 */
export const parseRestoreArgs = (argv: readonly string[]): RestoreArgs => {
  const found: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--') continue;
    const value = argv[i + 1];
    if (
      (flag !== '--copy' && flag !== '--identity') ||
      value === undefined ||
      value.startsWith('--') ||
      found[flag] !== undefined
    ) {
      throw new BackupError('bad-arguments', USAGE);
    }
    found[flag] = value;
    i += 1;
  }
  const copyPath = found['--copy'];
  const identityPath = found['--identity'];
  if (copyPath === undefined || identityPath === undefined) {
    throw new BackupError('bad-arguments', USAGE);
  }
  return { copyPath, identityPath };
};
