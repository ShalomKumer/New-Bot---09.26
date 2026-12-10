import { Encrypter } from 'age-encryption';
import type { Env } from './schema.js';

/**
 * Whether a string is a public age key the library can seal to. The checksum of its bech32 form is checked, so a mistyped key stops the boot
 * and is not found out at half past three at night; the private half (`AGE-SECRET-KEY-1...`) is refused here too.
 */
export const isAgeRecipient = (value: string): boolean => {
  try {
    new Encrypter().addRecipient(value);
    return true;
  } catch {
    return false;
  }
};

/** What the daily second copy needs: where it goes, who may write there, and the public key it is sealed to. */
export interface BackupSettings {
  readonly bucket: string;
  readonly region: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** The `age1...` public key of the owner's pair. The private half is never on the server. */
  readonly recipient: string;
}

/** The backup settings, or null when no copy is to be made (a development machine and the tests: none of the five is set). */
export const backupSettings = (env: Env): BackupSettings | null => {
  if (
    env.BACKUP_S3_BUCKET === undefined ||
    env.BACKUP_S3_REGION === undefined ||
    env.BACKUP_ACCESS_KEY_ID === undefined ||
    env.BACKUP_SECRET_ACCESS_KEY === undefined ||
    env.BACKUP_AGE_RECIPIENT === undefined
  ) {
    return null;
  }
  return {
    bucket: env.BACKUP_S3_BUCKET,
    region: env.BACKUP_S3_REGION,
    accessKeyId: env.BACKUP_ACCESS_KEY_ID,
    secretAccessKey: env.BACKUP_SECRET_ACCESS_KEY,
    recipient: env.BACKUP_AGE_RECIPIENT,
  };
};
