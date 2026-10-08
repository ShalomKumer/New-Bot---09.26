import { describe, expect, it } from 'vitest';
import {
  decodeBase32,
  encodeBase32,
  generateTotpSecret,
  matchTotp,
  otpauthUrl,
  TOTP_STEP_SECONDS,
  totpCodeForStep,
  totpStepAt,
} from './totp.js';

/** The shared secret of the RFC 4226 / RFC 6238 test vectors: the ASCII text below. */
const RFC_SECRET_TEXT = '12345678901234567890';
const RFC_SECRET = encodeBase32(Buffer.from(RFC_SECRET_TEXT, 'ascii'));

describe('base32', () => {
  it('encodes the way every authenticator app expects', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    // The RFC 4648 test vectors.
    expect(encodeBase32(Buffer.from('f'))).toBe('MY');
    expect(encodeBase32(Buffer.from('fo'))).toBe('MZXQ');
    expect(encodeBase32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });

  it('round-trips, in either case and with padding', () => {
    expect(decodeBase32(RFC_SECRET).toString('ascii')).toBe(RFC_SECRET_TEXT);
    expect(decodeBase32(RFC_SECRET.toLowerCase()).toString('ascii')).toBe(RFC_SECRET_TEXT);
    expect(decodeBase32('MZXW6YTBOI======').toString('ascii')).toBe('foobar');
  });

  it('refuses a character outside the alphabet', () => {
    expect(() => decodeBase32('GEZDGNB1')).toThrow();
    expect(() => decodeBase32('GEZD GNB')).toThrow();
  });
});

describe('totpCodeForStep', () => {
  // RFC 4226, Appendix D: the HOTP values for counters 0..9 (6 digits).
  it.each([
    [0, '755224'],
    [1, '287082'],
    [2, '359152'],
    [3, '969429'],
    [4, '338314'],
    [5, '254676'],
    [6, '287922'],
    [7, '162583'],
    [8, '399871'],
    [9, '520489'],
  ])('matches the RFC 4226 value for counter %i', (counter, expected) => {
    expect(totpCodeForStep(RFC_SECRET, counter)).toBe(expected);
  });

  // RFC 6238, Appendix B (SHA-1): the 8-digit values, last six digits.
  it.each([
    [59, '287082'],
    [1111111109, '081804'],
    [1111111111, '050471'],
    [1234567890, '005924'],
    [2000000000, '279037'],
    [20000000000, '353130'],
  ])('matches the RFC 6238 value at %i seconds', (seconds, expected) => {
    expect(totpCodeForStep(RFC_SECRET, totpStepAt(seconds * 1000))).toBe(expected);
  });

  it('keeps the leading zeros', () => {
    expect(totpCodeForStep(RFC_SECRET, totpStepAt(1111111109 * 1000))).toHaveLength(6);
  });
});

describe('matchTotp', () => {
  const now = 1_700_000_000_000;
  const step = totpStepAt(now);

  it('returns the step of a code for the current moment', () => {
    expect(matchTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step), now)).toBe(step);
  });

  it('accepts one step either side - a clock that drifts - and says which step it was', () => {
    expect(matchTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step - 1), now)).toBe(step - 1);
    expect(matchTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step + 1), now)).toBe(step + 1);
  });

  it('refuses two steps either side', () => {
    expect(matchTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step - 2), now)).toBeNull();
    expect(matchTotp(RFC_SECRET, totpCodeForStep(RFC_SECRET, step + 2), now)).toBeNull();
  });

  it('flips at the very edge of a step', () => {
    const lastMomentOfStep = (step + 1) * TOTP_STEP_SECONDS * 1000 - 1;
    const firstMomentOfNext = (step + 1) * TOTP_STEP_SECONDS * 1000;
    const code = totpCodeForStep(RFC_SECRET, step - 1);
    expect(matchTotp(RFC_SECRET, code, lastMomentOfStep)).toBe(step - 1);
    // One millisecond later the step that was "one back" is two back.
    expect(matchTotp(RFC_SECRET, code, firstMomentOfNext)).toBeNull();
  });

  it('refuses a code for another secret', () => {
    const other = generateTotpSecret();
    expect(matchTotp(RFC_SECRET, totpCodeForStep(other, step), now)).toBeNull();
  });

  it.each([
    ['empty', ''],
    ['too short', '12345'],
    ['too long', '1234567'],
    ['letters', 'abcdef'],
    ['padded with a space', ' 123456'],
  ])('refuses a code that is %s', (_label, code) => {
    expect(matchTotp(RFC_SECRET, code, now)).toBeNull();
  });
});

describe('generateTotpSecret', () => {
  it('is 160 bits of base32, and different every time', () => {
    const a = generateTotpSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(decodeBase32(a)).toHaveLength(20);
    expect(generateTotpSecret()).not.toBe(a);
  });
});

describe('otpauthUrl', () => {
  it('carries everything an app needs, and escapes the label', () => {
    const url = new URL(
      otpauthUrl({
        secretBase32: RFC_SECRET,
        account: 'a+b@example.com',
        issuer: 'Automatic Trading',
      }),
    );
    expect(url.protocol).toBe('otpauth:');
    expect(url.host).toBe('totp');
    expect(decodeURIComponent(url.pathname)).toBe('/Automatic Trading:a+b@example.com');
    expect(url.searchParams.get('secret')).toBe(RFC_SECRET);
    expect(url.searchParams.get('issuer')).toBe('Automatic Trading');
    expect(url.searchParams.get('algorithm')).toBe('SHA1');
    expect(url.searchParams.get('digits')).toBe('6');
    expect(url.searchParams.get('period')).toBe('30');
  });
});
