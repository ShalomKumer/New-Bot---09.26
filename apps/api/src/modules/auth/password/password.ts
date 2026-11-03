import { hash, verify } from '@node-rs/argon2';
import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Every hash we produce must carry this prefix; the test suite asserts it. */
export const EXPECTED_HASH_PREFIX = '$argon2id$';

/**
 * Argon2id (the library default - asserted by test, since its `Algorithm` enum
 * cannot be imported under `verbatimModuleSyntax`), tuned above the OWASP
 * minimum (m=19 MiB, t=2). 64 MiB / 3 passes makes each guess expensive on a
 * GPU while staying well under 100 ms here.
 */
const ARGON2_OPTIONS = {
  memoryCost: 65_536,
  timeCost: 3,
  parallelism: 1,
} as const;

/** Hashes a password with Argon2 and the options above. */
export const hashPassword = (password: string): Promise<string> => hash(password, ARGON2_OPTIONS);

/** Never throws: a malformed stored hash is simply "does not match". */
export const verifyPassword = async (storedHash: string, password: string): Promise<boolean> => {
  try {
    return await verify(storedHash, password, ARGON2_OPTIONS);
  } catch {
    return false;
  }
};

/**
 * A real hash to verify against when the account does not exist.
 *
 * Without this, a login for an unknown email returns instantly while a login
 * for a known email takes ~50 ms to check the password - and that timing gap
 * tells an attacker which emails are registered. Verifying a dummy hash makes
 * both paths cost the same.
 */
let dummyHash: Promise<string> | undefined;
/** The dummy hash, made once on first use and then reused. */
export const getDummyHash = (): Promise<string> => {
  dummyHash ??= hashPassword('dummy-password-only-for-timing-equalisation');
  return dummyHash;
};

/**
 * Password policy. Length is the strongest single control, so it is the main
 * rule; the maximum stops multi-megabyte inputs from tying up the hasher.
 * Passwords are never trimmed - a leading space is part of the password.
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `must be at most ${PASSWORD_MAX_LENGTH} characters`)
  .refine((value) => value.trim().length > 0, 'must not be only whitespace');

/** Cross-field rule applied where the email is known. */
export const passwordContainsEmail = (password: string, email: string): boolean => {
  const localPart = email.split('@')[0]?.toLowerCase() ?? '';
  const lowered = password.toLowerCase();
  return (
    lowered.includes(email.toLowerCase()) || (localPart.length >= 4 && lowered.includes(localPart))
  );
};
