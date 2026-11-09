/**
 * Client-side checks mirror the API's rules so most mistakes are caught before
 * a round trip. They are a convenience, never the authority: the API validates
 * again and its answer wins.
 */

const DISPLAY_NAME_MIN_LENGTH = 2;
const DISPLAY_NAME_MAX_LENGTH = 80;

/** A name is typed and is neither too short nor too long. */
export const validateDisplayName = (name: string): string | undefined => {
  const length = name.trim().length;
  if (length === 0) return 'נא להזין שם';
  if (length < DISPLAY_NAME_MIN_LENGTH || length > DISPLAY_NAME_MAX_LENGTH) {
    return `השם חייב להכיל ${DISPLAY_NAME_MIN_LENGTH} עד ${DISPLAY_NAME_MAX_LENGTH} תווים`;
  }
  return undefined;
};
