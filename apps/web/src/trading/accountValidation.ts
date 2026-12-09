/**
 * Client-side checks mirror the API's rules so most mistakes are caught
 * before a round trip. They are a convenience, never the authority: the API
 * validates again and its answer wins.
 */

const LABEL_MAX_LENGTH = 80;
const SUB_ACCOUNT_REF_MAX_LENGTH = 200;
const SECRET_MIN_LENGTH = 10;
const SECRET_MAX_LENGTH = 256;

/** The name given to the sub-account: typed, and not too long. */
export const validateLabel = (label: string): string | undefined => {
  const length = label.trim().length;
  if (length === 0) return 'נא להזין שם לתת-החשבון';
  if (length > LABEL_MAX_LENGTH) return `השם יכול להכיל עד ${LABEL_MAX_LENGTH} תווים`;
  return undefined;
};

/** The person's own note of the sub-account at the exchange (not the exchange's id): typed, and not too long. */
export const validateSubAccountRef = (value: string): string | undefined => {
  const length = value.trim().length;
  if (length === 0) return 'נא להזין את השם של התת-חשבון בבורסה';
  if (length > SUB_ACCOUNT_REF_MAX_LENGTH) {
    return `הטקסט יכול להכיל עד ${SUB_ACCOUNT_REF_MAX_LENGTH} תווים`;
  }
  return undefined;
};

// The API trims what it is given, so the length that counts is the trimmed one.
const validateSecret = (value: string, emptyMessage: string): string | undefined => {
  const length = value.trim().length;
  if (length === 0) return emptyMessage;
  if (length < SECRET_MIN_LENGTH || length > SECRET_MAX_LENGTH) {
    return `האורך חייב להיות בין ${SECRET_MIN_LENGTH} ל-${SECRET_MAX_LENGTH} תווים`;
  }
  return undefined;
};

/** The API key: typed, and of a length the API accepts. */
export const validateApiKey = (value: string): string | undefined =>
  validateSecret(value, 'נא להזין מפתח API');

/** The API secret: typed, and of a length the API accepts. */
export const validateApiSecret = (value: string): string | undefined =>
  validateSecret(value, 'נא להזין סוד API');
