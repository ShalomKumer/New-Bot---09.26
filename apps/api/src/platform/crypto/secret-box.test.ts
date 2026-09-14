import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptSecret,
  DecryptionFailedError,
  encryptSecret,
  loadEncryptionKey,
} from './secret-box.js';

const key = randomBytes(32);
const otherKey = randomBytes(32);
const context = 'exchangeAccounts:acc_123:apiKey';

describe('encryptSecret / decryptSecret', () => {
  it('round-trips the exact plaintext', () => {
    const plaintext = 'a-real-looking-binance-api-key-1234567890';
    const secret = encryptSecret(key, plaintext, context);

    expect(decryptSecret(key, secret, context)).toBe(plaintext);
  });

  it('produces different ciphertext each time, even for the same input', () => {
    // A fresh random IV every call. If two secrets ever looked identical it
    // would leak that a user re-used the same key twice.
    const a = encryptSecret(key, 'same-secret', context);
    const b = encryptSecret(key, 'same-secret', context);

    expect(a.ciphertext).not.toBe(b.ciphertext);
    expect(a.iv).not.toBe(b.iv);
  });

  it('rejects decryption with the wrong key', () => {
    const secret = encryptSecret(key, 'my-secret', context);
    expect(() => decryptSecret(otherKey, secret, context)).toThrow(DecryptionFailedError);
  });

  it('rejects a ciphertext that was tampered with', () => {
    const secret = encryptSecret(key, 'my-secret', context);
    const tamperedByte = Buffer.from(secret.ciphertext, 'base64');
    tamperedByte[0] = (tamperedByte[0] ?? 0) ^ 0xff;

    const tampered = { ...secret, ciphertext: tamperedByte.toString('base64') };
    expect(() => decryptSecret(key, tampered, context)).toThrow(DecryptionFailedError);
  });

  it('rejects a forged authentication tag', () => {
    const secret = encryptSecret(key, 'my-secret', context);
    const forgedTag = { ...secret, tag: randomBytes(16).toString('base64') };
    expect(() => decryptSecret(key, forgedTag, context)).toThrow(DecryptionFailedError);
  });

  it('rejects decryption under the wrong context', () => {
    // Simulates a stolen ciphertext copy-pasted from one exchange account's
    // document into another - the exact scenario the AAD binding exists to stop.
    const secret = encryptSecret(key, 'my-secret', context);
    const wrongContext = 'exchangeAccounts:acc_999:apiKey';

    expect(() => decryptSecret(key, secret, wrongContext)).toThrow(DecryptionFailedError);
  });

  it('never throws a message that reveals which check failed', () => {
    const secret = encryptSecret(key, 'my-secret', context);
    try {
      decryptSecret(otherKey, secret, context);
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as Error).message).toBe('Failed to decrypt secret');
    }
  });

  it('handles an empty plaintext without special-casing it', () => {
    const secret = encryptSecret(key, '', context);
    expect(decryptSecret(key, secret, context)).toBe('');
  });

  it('handles unicode plaintext correctly', () => {
    const plaintext = 'מפתח-בעברית-🔑-secret';
    const secret = encryptSecret(key, plaintext, context);
    expect(decryptSecret(key, secret, context)).toBe(plaintext);
  });
});

describe('loadEncryptionKey', () => {
  it('accepts a valid base64-encoded 32-byte key', () => {
    const validKey = randomBytes(32).toString('base64');
    expect(loadEncryptionKey(validKey).length).toBe(32);
  });

  it('rejects a key that decodes to the wrong length', () => {
    expect(() => loadEncryptionKey(randomBytes(16).toString('base64'))).toThrow(/32 bytes/);
    expect(() => loadEncryptionKey(randomBytes(64).toString('base64'))).toThrow(/32 bytes/);
  });

  it('never echoes the invalid key value in its error', () => {
    const badKey = randomBytes(16).toString('base64');
    try {
      loadEncryptionKey(badKey);
      expect.unreachable('should have thrown');
    } catch (error) {
      expect((error as Error).message).not.toContain(badKey);
    }
  });
});
