/**
 * Client-side checks mirror the API's rules so most mistakes are caught before
 * a round trip. They are a convenience, never the authority: the API validates
 * again and its answer wins.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
const DISPLAY_NAME_MIN_LENGTH = 2;
const DISPLAY_NAME_MAX_LENGTH = 80;
const EMAIL_MAX_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const validateEmail = (email: string): string | undefined => {
  const trimmed = email.trim();
  if (trimmed === '') return 'נא להזין כתובת אימייל';
  if (trimmed.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(trimmed)) {
    return 'כתובת האימייל אינה תקינה';
  }
  return undefined;
};

/** A new address for an account that has one already: a valid address, and a different one. */
export const validateNewEmail = (email: string, currentEmail: string): string | undefined => {
  const problem = validateEmail(email);
  if (problem !== undefined) return problem;
  if (email.trim().toLowerCase() === currentEmail.toLowerCase()) {
    return 'זו כבר כתובת האימייל של החשבון';
  }
  return undefined;
};

export const validateDisplayName = (name: string): string | undefined => {
  const length = name.trim().length;
  if (length === 0) return 'נא להזין שם';
  if (length < DISPLAY_NAME_MIN_LENGTH || length > DISPLAY_NAME_MAX_LENGTH) {
    return `השם חייב להכיל ${DISPLAY_NAME_MIN_LENGTH} עד ${DISPLAY_NAME_MAX_LENGTH} תווים`;
  }
  return undefined;
};

const containsEmail = (password: string, email: string): boolean => {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail === '') return false;
  const localPart = normalizedEmail.split('@')[0] ?? '';
  const lowered = password.toLowerCase();
  return (
    lowered.includes(normalizedEmail) || (localPart.length >= 4 && lowered.includes(localPart))
  );
};

/** Passwords are never trimmed: a leading space is part of the password. */
export const validateNewPassword = (password: string, email: string): string | undefined => {
  if (password === '') return 'נא לבחור סיסמה';
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `הסיסמה חייבת להכיל לפחות ${PASSWORD_MIN_LENGTH} תווים`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `הסיסמה יכולה להכיל עד ${PASSWORD_MAX_LENGTH} תווים`;
  }
  if (password.trim() === '') return 'הסיסמה לא יכולה להיות רווחים בלבד';
  if (containsEmail(password, email)) return 'הסיסמה לא יכולה להכיל את כתובת האימייל';
  return undefined;
};

/** A new password for an account that already has one: the policy, and not the same one again. */
export const validateChangedPassword = (
  current: string,
  next: string,
  email: string,
): string | undefined =>
  validateNewPassword(next, email) ?? (next === current ? 'הסיסמה החדשה זהה לנוכחית' : undefined);

export const validatePasswordConfirmation = (
  password: string,
  confirmation: string,
): string | undefined => {
  if (confirmation === '') return 'נא להזין את הסיסמה שוב';
  if (confirmation !== password) return 'הסיסמאות אינן תואמות';
  return undefined;
};

/** A login only checks that something was typed; the policy applies to new passwords. */
export const validateExistingPassword = (password: string): string | undefined =>
  password === '' ? 'נא להזין סיסמה' : undefined;

/** An authenticator app shows the code in two groups of three ("123 456"): the space is not part of it. */
export const normalizeTwoFactorCode = (value: string): string => value.replace(/\s+/g, '');

/** A backup code as typed once spaces are gone: ten letters/digits, a dash in the middle optional. */
const BACKUP_CODE = /^[a-z0-9]{5}-?[a-z0-9]{5}$/i;

export const validateTwoFactorCode = (value: string): string | undefined => {
  const code = normalizeTwoFactorCode(value);
  if (code === '') return 'נא להזין את הקוד מהאפליקציה';
  if (!/^\d{6}$/.test(code)) return 'הקוד הוא בן 6 ספרות';
  return undefined;
};

/** Where a backup code is accepted too: the app's six digits, or `xxxxx-xxxxx`. */
export const validateSecondFactor = (value: string, backup: boolean): string | undefined => {
  if (!backup) return validateTwoFactorCode(value);
  const code = normalizeTwoFactorCode(value);
  if (code === '') return 'נא להזין קוד גיבוי';
  if (!BACKUP_CODE.test(code)) return 'קוד גיבוי הוא בן 10 תווים, למשל abcde-fghjk';
  return undefined;
};
