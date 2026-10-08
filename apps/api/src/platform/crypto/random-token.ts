import { createHash, randomBytes } from 'node:crypto';

/** `bytes` bytes of cryptographic randomness, base64url-encoded. */
export const randomUrlSafeToken = (bytes: number): string =>
  randomBytes(bytes).toString('base64url');

/** What is stored in place of a token: the token itself exists only inside the email. */
export const sha256Hex = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex');
