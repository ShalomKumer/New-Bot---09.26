/**
 * Client-side checks mirror the API's rules so most mistakes are caught before
 * a round trip. They are a convenience, never the authority: the API validates
 * again and its answer wins.
 */

/** An authenticator app shows the code in two groups of three ("123 456"): the space is not part of it. */
export const normalizeTwoFactorCode = (value: string): string => value.replace(/\s+/g, '');

/** A backup code as typed once spaces are gone: ten letters/digits, a dash in the middle optional. */
const BACKUP_CODE = /^[a-z0-9]{5}-?[a-z0-9]{5}$/i;

/** The app's code: six digits, once spaces are gone. */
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
