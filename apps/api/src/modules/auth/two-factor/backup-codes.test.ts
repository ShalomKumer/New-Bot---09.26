import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  BACKUP_CODE_COUNT,
  generateBackupCodes,
  hashBackupCode,
  normalizeBackupCode,
} from './backup-codes.js';
import { twoFactorCodeSchema, totpCodeSchema } from './two-factor.schemas.js';

const key = Buffer.alloc(32, 7);
const owner = new Types.ObjectId();

describe('generateBackupCodes', () => {
  it('makes ten distinct codes in the xxxxx-xxxxx form, without confusable characters', () => {
    const codes = generateBackupCodes();
    expect(codes).toHaveLength(BACKUP_CODE_COUNT);
    expect(new Set(codes).size).toBe(BACKUP_CODE_COUNT);
    for (const code of codes) expect(code).toMatch(/^[a-hj-km-np-z2-9]{5}-[a-hj-km-np-z2-9]{5}$/);
  });

  it('does not repeat between sets', () => {
    expect(generateBackupCodes()).not.toEqual(generateBackupCodes());
  });
});

describe('normalizeBackupCode', () => {
  it('forgives dashes, spaces and capitals', () => {
    expect(normalizeBackupCode('ABCDE-FGHJK')).toBe('abcdefghjk');
    expect(normalizeBackupCode('  abcde fghjk ')).toBe('abcdefghjk');
    expect(normalizeBackupCode('abcdefghjk')).toBe('abcdefghjk');
  });

  it('refuses what cannot be a code: wrong length, or characters outside the alphabet', () => {
    expect(normalizeBackupCode('')).toBeNull();
    expect(normalizeBackupCode('abcde-fghj')).toBeNull();
    expect(normalizeBackupCode('abcde-fghjkk')).toBeNull();
    expect(normalizeBackupCode('abcde-fghjl')).toBeNull(); // l is not in the alphabet
    expect(normalizeBackupCode('abcde-fghj0')).toBeNull();
  });
});

describe('hashBackupCode', () => {
  it('is the same for any way of typing the same code', () => {
    expect(hashBackupCode(key, owner, 'abcde-fghjk')).toBe(
      hashBackupCode(key, owner, 'ABCDEFGHJK'),
    );
  });

  it('is bound to the owner and to the key', () => {
    const base = hashBackupCode(key, owner, 'abcde-fghjk');
    expect(hashBackupCode(key, new Types.ObjectId(), 'abcde-fghjk')).not.toBe(base);
    expect(hashBackupCode(Buffer.alloc(32, 8), owner, 'abcde-fghjk')).not.toBe(base);
  });

  it('never contains the code and is null for what cannot be one', () => {
    const hash = hashBackupCode(key, owner, 'abcde-fghjk');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain('abcde');
    expect(hashBackupCode(key, owner, 'nope')).toBeNull();
  });
});

describe('the code schemas', () => {
  it('accepts the app code and a backup code, trimmed', () => {
    expect(twoFactorCodeSchema.parse(' 123456 ')).toBe('123456');
    expect(twoFactorCodeSchema.parse('ABCDE-fghjk')).toBe('ABCDE-fghjk');
    expect(twoFactorCodeSchema.parse('abcde fghjk')).toBe('abcde fghjk');
  });

  it('refuses everything else, including a megabyte of dashes', () => {
    for (const bad of [
      '',
      '12345',
      '1234567',
      'abcde-fghj',
      'abcde--fghjk-x',
      '-'.repeat(1_000_000),
    ]) {
      expect(twoFactorCodeSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('keeps the first code of a setup to the six digits', () => {
    expect(totpCodeSchema.safeParse('abcde-fghjk').success).toBe(false);
    expect(totpCodeSchema.safeParse('123456').success).toBe(true);
  });
});
