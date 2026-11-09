/**
 * Client-side checks mirror the API's rules so most mistakes are caught before
 * a round trip. They are a convenience, never the authority: the API validates
 * again and its answer wins.
 */

const EMAIL_MAX_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An address is typed, is not too long, and has the shape of one. */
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
