import { describe, expect, it } from 'vitest';
import {
  EXPECTED_HASH_PREFIX,
  getDummyHash,
  hashPassword,
  passwordContainsEmail,
  passwordSchema,
  verifyPassword,
} from './password.js';

describe('hashPassword / verifyPassword', () => {
  it('uses Argon2id - the library default we rely on', async () => {
    const hashed = await hashPassword('correct horse battery staple');
    expect(hashed.startsWith(EXPECTED_HASH_PREFIX)).toBe(true);
  });

  it('never stores the plaintext', async () => {
    const password = 'correct horse battery staple';
    const hashed = await hashPassword(password);
    expect(hashed).not.toContain(password);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hashed = await hashPassword('correct horse battery staple');
    expect(await verifyPassword(hashed, 'correct horse battery staple')).toBe(true);
    expect(await verifyPassword(hashed, 'correct horse battery stapl')).toBe(false);
    expect(await verifyPassword(hashed, 'Correct horse battery staple')).toBe(false);
  });

  it('salts: the same password hashes differently every time', async () => {
    const a = await hashPassword('same password here');
    const b = await hashPassword('same password here');
    expect(a).not.toBe(b);
    expect(await verifyPassword(a, 'same password here')).toBe(true);
    expect(await verifyPassword(b, 'same password here')).toBe(true);
  });

  it('treats a leading or trailing space as part of the password', async () => {
    const hashed = await hashPassword(' padded password ');
    expect(await verifyPassword(hashed, 'padded password')).toBe(false);
    expect(await verifyPassword(hashed, ' padded password ')).toBe(true);
  });

  it('returns false, not an exception, for a corrupt stored hash', async () => {
    expect(await verifyPassword('not-a-real-hash', 'anything')).toBe(false);
    expect(await verifyPassword('', 'anything')).toBe(false);
    expect(await verifyPassword('$argon2id$v=19$m=1$t=1$broken', 'anything')).toBe(false);
  });

  it('handles unicode passwords', async () => {
    const hashed = await hashPassword('סיסמה חזקה מאוד 🔐');
    expect(await verifyPassword(hashed, 'סיסמה חזקה מאוד 🔐')).toBe(true);
    expect(await verifyPassword(hashed, 'סיסמה חזקה מאוד')).toBe(false);
  });
});

describe('getDummyHash', () => {
  it('is a real Argon2id hash so a verify against it costs real time', async () => {
    const dummy = await getDummyHash();
    expect(dummy.startsWith(EXPECTED_HASH_PREFIX)).toBe(true);
  });

  it('is computed once and reused', async () => {
    expect(await getDummyHash()).toBe(await getDummyHash());
  });

  it('never matches an attacker-supplied password', async () => {
    const dummy = await getDummyHash();
    expect(await verifyPassword(dummy, 'password')).toBe(false);
    expect(await verifyPassword(dummy, '')).toBe(false);
  });
});

describe('passwordSchema', () => {
  it('accepts a password of at least 10 characters', () => {
    expect(passwordSchema.safeParse('abcdefghij').success).toBe(true);
    expect(passwordSchema.safeParse('correct horse battery staple').success).toBe(true);
  });

  it('rejects short passwords', () => {
    expect(passwordSchema.safeParse('abcdefghi').success).toBe(false);
    expect(passwordSchema.safeParse('').success).toBe(false);
  });

  it('rejects passwords longer than 128 characters (hasher DoS)', () => {
    expect(passwordSchema.safeParse('x'.repeat(128)).success).toBe(true);
    expect(passwordSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });

  it('rejects whitespace-only passwords even when long enough', () => {
    expect(passwordSchema.safeParse('            ').success).toBe(false);
  });

  it('does not trim - surrounding spaces count as characters', () => {
    const result = passwordSchema.safeParse('  abcdefgh  ');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('  abcdefgh  ');
  });

  it('rejects non-strings', () => {
    expect(passwordSchema.safeParse(1234567890).success).toBe(false);
    expect(passwordSchema.safeParse(null).success).toBe(false);
  });
});

describe('passwordContainsEmail', () => {
  it('flags a password containing the full email, any case', () => {
    expect(passwordContainsEmail('MyDani@Example.comPass', 'dani@example.com')).toBe(true);
  });

  it('flags a password containing the local part of the email', () => {
    expect(passwordContainsEmail('shalom12345', 'shalom@example.com')).toBe(true);
    expect(passwordContainsEmail('xxSHALOMxx', 'shalom@example.com')).toBe(true);
  });

  it('ignores very short local parts to avoid false positives', () => {
    // "ab" appears in countless words; blocking it would be absurd.
    expect(passwordContainsEmail('absolutely fine', 'ab@example.com')).toBe(false);
  });

  it('passes an unrelated password', () => {
    expect(passwordContainsEmail('correct horse battery staple', 'dani@example.com')).toBe(false);
  });
});
