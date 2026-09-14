import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_LENGTH_BYTES = 32;
const IV_LENGTH_BYTES = 12;

/**
 * An encrypted secret at rest (an exchange API key or secret key).
 * Every field is required to decrypt - there is no way to read the plaintext
 * back from a partial record.
 */
export interface EncryptedSecret {
  readonly v: 1;
  readonly iv: string; // base64
  readonly ciphertext: string; // base64
  readonly tag: string; // base64, GCM authentication tag
}

export class DecryptionFailedError extends Error {
  constructor() {
    // Deliberately generic: never reveal WHY it failed (wrong key, tampered
    // bytes, wrong owner). All of those are handled identically by the caller.
    super('Failed to decrypt secret');
    this.name = 'DecryptionFailedError';
  }
}

/**
 * Decode and validate the master encryption key once at boot.
 * Throws with a message safe to log (names the problem, never the value).
 */
export const loadEncryptionKey = (base64Key: string): Buffer => {
  let key: Buffer;
  try {
    key = Buffer.from(base64Key, 'base64');
  } catch {
    throw new Error('ENCRYPTION_KEY is not valid base64');
  }

  if (key.length !== KEY_LENGTH_BYTES) {
    throw new Error(`ENCRYPTION_KEY must decode to ${KEY_LENGTH_BYTES} bytes (got ${key.length})`);
  }

  return key;
};

/**
 * Encrypt a secret for storage.
 *
 * `context` is bound into the ciphertext as authenticated (but not secret)
 * data - typically `${ownerCollection}:${ownerId}:${fieldName}`. It does not
 * hide anything; it makes the ciphertext only decryptable under the SAME
 * context it was encrypted with. That is what stops a stolen ciphertext from
 * one record being copy-pasted into another and decrypting successfully - a
 * real risk in a system where every user's keys sit in the same collection.
 */
export const encryptSecret = (key: Buffer, plaintext: string, context: string): EncryptedSecret => {
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  cipher.setAAD(Buffer.from(context, 'utf8'));

  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    v: 1,
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    tag: tag.toString('base64'),
  };
};

/**
 * Decrypt a secret. Throws `DecryptionFailedError` if the key is wrong, the
 * bytes were tampered with, or `context` does not match what it was encrypted
 * with - all three look identical from the outside, on purpose.
 */
export const decryptSecret = (key: Buffer, secret: EncryptedSecret, context: string): string => {
  try {
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(secret.iv, 'base64'));
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(Buffer.from(secret.tag, 'base64'));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(secret.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return plaintext.toString('utf8');
  } catch {
    throw new DecryptionFailedError();
  }
};
