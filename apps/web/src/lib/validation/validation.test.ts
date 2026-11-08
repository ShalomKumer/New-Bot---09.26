import { describe, expect, it } from 'vitest';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateExistingPassword,
  validateChangedPassword,
  validateNewPassword,
  validatePasswordConfirmation,
} from './password.js';
import { validateDisplayName } from './displayName.js';
import { validateEmail } from './email.js';
import {
  normalizeTwoFactorCode,
  validateSecondFactor,
  validateTwoFactorCode,
} from './secondFactor.js';

describe('validateEmail', () => {
  it('accepts a normal address, with surrounding whitespace', () => {
    expect(validateEmail('dana@example.com')).toBeUndefined();
    expect(validateEmail('  dana@example.com  ')).toBeUndefined();
  });

  it('rejects empty, malformed and oversized addresses', () => {
    expect(validateEmail('')).toBe('נא להזין כתובת אימייל');
    expect(validateEmail('   ')).toBe('נא להזין כתובת אימייל');
    expect(validateEmail('dana')).toBe('כתובת האימייל אינה תקינה');
    expect(validateEmail('dana@')).toBe('כתובת האימייל אינה תקינה');
    expect(validateEmail('dana@example')).toBe('כתובת האימייל אינה תקינה');
    expect(validateEmail('da na@example.com')).toBe('כתובת האימייל אינה תקינה');
    expect(validateEmail(`${'a'.repeat(250)}@x.io`)).toBe('כתובת האימייל אינה תקינה');
  });
});

describe('validateDisplayName', () => {
  it('needs 2 to 80 characters after trimming', () => {
    expect(validateDisplayName('דן')).toBeUndefined();
    expect(validateDisplayName('  דן  ')).toBeUndefined();
    expect(validateDisplayName('a'.repeat(80))).toBeUndefined();
    expect(validateDisplayName('')).toBe('נא להזין שם');
    expect(validateDisplayName('   ')).toBe('נא להזין שם');
    expect(validateDisplayName('ד')).toMatch(/2 עד 80/);
    expect(validateDisplayName('a'.repeat(81))).toMatch(/2 עד 80/);
  });
});

describe('validateChangedPassword', () => {
  const email = 'dana.levi@example.com';
  const current = 'correct horse battery staple';

  it('accepts a different password that meets the policy', () => {
    expect(validateChangedPassword(current, 'a brand new passphrase', email)).toBeUndefined();
  });

  it('applies the policy first', () => {
    expect(validateChangedPassword(current, 'short', email)).toMatch(/לפחות 10/);
    expect(validateChangedPassword(current, `${email} is my password`, email)).toBe(
      'הסיסמה לא יכולה להכיל את כתובת האימייל',
    );
  });

  it('refuses the password the account already has', () => {
    expect(validateChangedPassword(current, current, email)).toBe('הסיסמה החדשה זהה לנוכחית');
  });

  it('treats a different case or a trailing space as a different password', () => {
    expect(validateChangedPassword(current, current.toUpperCase(), email)).toBeUndefined();
    expect(validateChangedPassword(current, `${current} `, email)).toBeUndefined();
  });
});

describe('validateNewPassword', () => {
  const email = 'dana.levi@example.com';

  it('accepts a password at the boundaries', () => {
    expect(validateNewPassword('x'.repeat(PASSWORD_MIN_LENGTH), email)).toBeUndefined();
    expect(validateNewPassword('x'.repeat(PASSWORD_MAX_LENGTH), email)).toBeUndefined();
  });

  it('rejects empty and out-of-range lengths', () => {
    expect(validateNewPassword('', email)).toBe('נא לבחור סיסמה');
    expect(validateNewPassword('x'.repeat(PASSWORD_MIN_LENGTH - 1), email)).toMatch(/לפחות 10/);
    expect(validateNewPassword('x'.repeat(PASSWORD_MAX_LENGTH + 1), email)).toMatch(/עד 128/);
  });

  it('rejects whitespace-only, but keeps surrounding spaces as part of the password', () => {
    expect(validateNewPassword(' '.repeat(12), email)).toBe('הסיסמה לא יכולה להיות רווחים בלבד');
    expect(validateNewPassword('  secret pass  ', email)).toBeUndefined();
  });

  it('rejects a password containing the email or its local part, in any case', () => {
    expect(validateNewPassword('Dana.Levi@Example.com!', email)).toBe(
      'הסיסמה לא יכולה להכיל את כתובת האימייל',
    );
    expect(validateNewPassword('xxDANA.LEVIxx', email)).toBe(
      'הסיסמה לא יכולה להכיל את כתובת האימייל',
    );
    expect(validateNewPassword('xxDANA.LEVIxx', `  ${email}  `)).toBe(
      'הסיסמה לא יכולה להכיל את כתובת האימייל',
    );
  });

  it('ignores a local part shorter than 4 characters and an empty email', () => {
    expect(validateNewPassword('abc-is-inside-here', 'abc@example.com')).toBeUndefined();
    expect(validateNewPassword('anything goes here', '')).toBeUndefined();
  });
});

describe('validatePasswordConfirmation', () => {
  it('must match exactly', () => {
    expect(validatePasswordConfirmation('secret pass 1', 'secret pass 1')).toBeUndefined();
    expect(validatePasswordConfirmation('secret pass 1', '')).toBe('נא להזין את הסיסמה שוב');
    expect(validatePasswordConfirmation('secret pass 1', 'secret pass 2')).toBe(
      'הסיסמאות אינן תואמות',
    );
    expect(validatePasswordConfirmation('secret pass 1', 'Secret pass 1')).toBe(
      'הסיסמאות אינן תואמות',
    );
  });
});

describe('validateExistingPassword', () => {
  it('only requires something to be typed', () => {
    expect(validateExistingPassword('')).toBe('נא להזין סיסמה');
    expect(validateExistingPassword('x')).toBeUndefined();
  });
});

describe('two-factor code', () => {
  it('drops the spaces an authenticator app puts in the middle', () => {
    expect(normalizeTwoFactorCode(' 123 456 ')).toBe('123456');
    expect(normalizeTwoFactorCode('123\u00a0456')).toBe('123456');
    expect(normalizeTwoFactorCode('123456')).toBe('123456');
  });

  it('accepts exactly six digits, with or without that space', () => {
    expect(validateTwoFactorCode('123456')).toBeUndefined();
    expect(validateTwoFactorCode('123 456')).toBeUndefined();
    expect(validateTwoFactorCode('000000')).toBeUndefined();
  });

  it.each([
    ['', 'נא להזין את הקוד מהאפליקציה'],
    ['   ', 'נא להזין את הקוד מהאפליקציה'],
    ['12345', 'הקוד הוא בן 6 ספרות'],
    ['1234567', 'הקוד הוא בן 6 ספרות'],
    ['12345a', 'הקוד הוא בן 6 ספרות'],
    ['١٢٣٤٥٦', 'הקוד הוא בן 6 ספרות'],
  ])('refuses %j', (value, message) => {
    expect(validateTwoFactorCode(value)).toBe(message);
  });
});

describe('validateSecondFactor', () => {
  it('is the app code check while the switch is off', () => {
    expect(validateSecondFactor('123456', false)).toBeUndefined();
    expect(validateSecondFactor('abcde-fghjk', false)).toBe('הקוד הוא בן 6 ספרות');
  });

  it.each(['abcde-fghjk', 'ABCDE-FGHJK', 'abcdefghjk', ' abcde fghjk '])(
    'accepts a backup code typed as %j',
    (value) => {
      expect(validateSecondFactor(value, true)).toBeUndefined();
    },
  );

  it.each([
    ['', 'נא להזין קוד גיבוי'],
    ['abcde-fghj', 'קוד גיבוי הוא בן 10 תווים, למשל abcde-fghjk'],
    ['abcde-fghjkl', 'קוד גיבוי הוא בן 10 תווים, למשל abcde-fghjk'],
    ['abc--de-fghjk', 'קוד גיבוי הוא בן 10 תווים, למשל abcde-fghjk'],
    ['abcde_fghjk', 'קוד גיבוי הוא בן 10 תווים, למשל abcde-fghjk'],
  ])('refuses %j as a backup code', (value, message) => {
    expect(validateSecondFactor(value, true)).toBe(message);
  });
});
