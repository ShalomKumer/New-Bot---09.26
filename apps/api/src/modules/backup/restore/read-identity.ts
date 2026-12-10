import { BackupError } from '../backup.errors.js';

/**
 * The private age key out of the text of a key file (what `age-keygen -o` writes: comment lines starting with `#`, then one
 * `AGE-SECRET-KEY-1...` line). The first such line is the key. The error says what is wrong with the file and never quotes a line of it.
 */
export const identityFromFileText = (text: string): string => {
  const keys = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('AGE-SECRET-KEY-1'));
  const [first] = keys;
  if (first === undefined) {
    throw new BackupError(
      'bad-key-file',
      'The key file holds no line that starts with AGE-SECRET-KEY-1',
    );
  }
  return first;
};
