import { createHmac, randomInt } from 'node:crypto';
import type { Types } from 'mongoose';

/** How many one-time codes an account holds after turning two-factor on, or asking for a new set. */
export const BACKUP_CODE_COUNT = 10;

/**
 * Lowercase letters and digits without the ones that are read wrong on paper (`i l o 0 1`): 31 symbols,
 * ten of them is about 49.5 bits - far out of reach of the code lock (5 tries per 15 minutes).
 */
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const HALF = 5;
const LENGTH = HALF * 2;

/** What the schema lets in: the shape of a typed code, dashes and spaces and capitals allowed. */
export const BACKUP_CODE_SHAPE = /^[a-z0-9]{5}[\s-]*[a-z0-9]{5}$/i;

/** The six digits an authenticator app shows. Anything else asked as a "code" is read as a backup code. */
export const TOTP_CODE_SHAPE = /^\d{6}$/;

/**
 * A typed code as it is stored and compared: no spaces, no dashes, lowercase. `null` when what is left
 * is not made of the alphabet - such a code cannot exist, so it is refused without looking anything up.
 */
export const normalizeBackupCode = (typed: string): string | null => {
  const clean = typed.replace(/[\s-]+/g, '').toLowerCase();
  if (clean.length !== LENGTH) return null;
  for (const character of clean) if (!ALPHABET.includes(character)) return null;
  return clean;
};

/** The ten codes of a new set, as the person sees and saves them: `xxxxx-xxxxx`. */
export const generateBackupCodes = (count: number = BACKUP_CODE_COUNT): string[] => {
  const codes = new Set<string>();
  while (codes.size < count) {
    let raw = '';
    // `randomInt` is uniform: no modulo bias toward the first symbols of the alphabet.
    for (let i = 0; i < LENGTH; i += 1) raw += ALPHABET[randomInt(ALPHABET.length)];
    codes.add(`${raw.slice(0, HALF)}-${raw.slice(HALF)}`);
  }
  return [...codes];
};

const ownerKeyOf = (encryptionKey: Buffer, userId: Types.ObjectId | string): Buffer =>
  createHmac('sha256', encryptionKey)
    .update(`user:${String(userId)}:twoFactorBackupCodes`)
    .digest();

const hashNormalized = (ownerKey: Buffer, normalized: string): string =>
  createHmac('sha256', ownerKey).update(normalized).digest('hex');

/**
 * The stored form of a code: an HMAC-SHA256 under a key derived from `ENCRYPTION_KEY` AND the owner, so
 * a dump of the database is not a list of codes (the key is not in it), and a hash copied onto another
 * account matches nothing. Keyed, not a plain hash: ten characters are guessable offline without a key.
 *
 * Returns `null` for a typed code that cannot exist (see `normalizeBackupCode`).
 */
export const hashBackupCode = (
  encryptionKey: Buffer,
  userId: Types.ObjectId | string,
  typed: string,
): string | null => {
  const normalized = normalizeBackupCode(typed);
  return normalized === null ? null : hashNormalized(ownerKeyOf(encryptionKey, userId), normalized);
};

/** A fresh set and its stored form, the owner's key derived once. The codes are made from the alphabet, so each one hashes. */
export const newBackupCodeSet = (
  encryptionKey: Buffer,
  userId: Types.ObjectId | string,
): { codes: string[]; hashes: string[] } => {
  const ownerKey = ownerKeyOf(encryptionKey, userId);
  const codes = generateBackupCodes();
  return {
    codes,
    hashes: codes.map((code) => hashNormalized(ownerKey, code.replace('-', ''))),
  };
};
