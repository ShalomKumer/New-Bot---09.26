/**
 * Client-side checks mirror the API's rules so most mistakes are caught before
 * a round trip. They are a convenience, never the authority: the API validates
 * again and its answer wins.
 */

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

/** Whether the password holds the address, or the part of it before the @ (when that has four letters or more). */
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

/** The confirmation is typed and is the same as the password. */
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
