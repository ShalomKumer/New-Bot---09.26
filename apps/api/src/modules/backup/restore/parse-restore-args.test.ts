import { describe, expect, it } from 'vitest';
import { BackupError } from '../backup.errors.js';
import { identityFromFileText } from './read-identity.js';
import { parseRestoreArgs } from './parse-restore-args.js';

const codeOf = (action: () => unknown): string | undefined => {
  try {
    action();
  } catch (error) {
    return error instanceof BackupError ? error.code : 'other';
  }
  return undefined;
};

describe('the arguments of the restore script', () => {
  it('reads the two paths, with or without the "--" the package manager passes along', () => {
    expect(parseRestoreArgs(['--copy', 'a.age', '--identity', 'key.txt'])).toEqual({
      copyPath: 'a.age',
      identityPath: 'key.txt',
    });
    expect(parseRestoreArgs(['--', '--identity', 'key.txt', '--copy', 'a.age'])).toEqual({
      copyPath: 'a.age',
      identityPath: 'key.txt',
    });
  });

  it('refuses a missing path, a missing value, a repeated flag and any flag it does not know', () => {
    for (const argv of [
      [],
      ['--copy', 'a.age'],
      ['--identity', 'k'],
      ['--copy', '--identity', 'k'],
      ['--copy', 'a', '--copy', 'b', '--identity', 'k'],
      ['--copy', 'a', '--identity', 'k', '--key', 'AGE-SECRET-KEY-1ABC'],
      ['--copy', 'a', '--identity'],
      ['a.age', 'key.txt'],
    ]) {
      expect(
        codeOf(() => parseRestoreArgs(argv)),
        argv.join(' '),
      ).toBe('bad-arguments');
    }
  });

  it('has no flag that takes the key itself: a key typed on the command line would stay in the history', () => {
    expect(
      codeOf(() => parseRestoreArgs(['--copy', 'a', '--secret-key', 'AGE-SECRET-KEY-1X'])),
    ).toBe('bad-arguments');
  });
});

describe('the key file', () => {
  const key = `AGE-SECRET-KEY-1${'Q'.repeat(58)}`;

  it('gives the key line of what age-keygen writes, past its comments', () => {
    const text = `# created: 2026-12-10T10:00:00+02:00\n# public key: age1abc\n${key}\n`;
    expect(identityFromFileText(text)).toBe(key);
    expect(identityFromFileText(text.replace(/\n/g, '\r\n'))).toBe(key);
    expect(identityFromFileText(`  ${key}  `)).toBe(key);
  });

  it('refuses a file with no key line, without quoting what it holds', () => {
    let message = '';
    try {
      identityFromFileText('# only comments\nage1publicpartonlySENTINEL\n');
    } catch (error) {
      message = error instanceof Error ? error.message : '';
      expect(error).toBeInstanceOf(BackupError);
    }
    expect(message.length).toBeGreaterThan(0);
    expect(message.toLowerCase()).not.toContain('sentinel');
  });
});
