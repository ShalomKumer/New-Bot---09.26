import { randomBytes } from 'node:crypto';

/** `bytes` bytes of cryptographic randomness, base64url-encoded. */
export const randomUrlSafeToken = (bytes: number): string =>
  randomBytes(bytes).toString('base64url');
