/**
 * Client-side checks mirror the API's rules so most mistakes are caught
 * before a round trip. They are a convenience, never the authority: the API
 * validates again and its answer wins.
 */

const KEY_PATTERN = /^[a-z0-9][a-z0-9-]*[a-z0-9]$/;
const SYMBOL_PATTERN = /^[A-Z0-9]+$/;
const TIMEFRAME_PATTERN = /^[1-9][0-9]*(m|h|[dD]|[wW]|M)$/;

const NAME_MIN_LENGTH = 2;
const NAME_MAX_LENGTH = 120;
const SHORT_DESCRIPTION_MAX_LENGTH = 200;
const DESCRIPTION_MAX_LENGTH = 5000;
const IMAGE_URL_MAX_LENGTH = 500;

/** Immutable once created - only the create form validates it. */
export const validateBotKey = (value: string): string | undefined => {
  const trimmed = value.trim();
  if (trimmed === '') return 'נא להזין מזהה לאסטרטגיה';
  if (trimmed.length < 3 || trimmed.length > 64 || !KEY_PATTERN.test(trimmed)) {
    return 'המזהה יכול להכיל רק אותיות לועזיות קטנות, ספרות ומקפים, 3 עד 64 תווים';
  }
  return undefined;
};

/** The message for a name that is empty or outside the allowed length; nothing for a valid one. */
export const validateBotName = (value: string): string | undefined => {
  const length = value.trim().length;
  if (length === 0) return 'נא להזין שם לאסטרטגיה';
  if (length < NAME_MIN_LENGTH || length > NAME_MAX_LENGTH) {
    return `השם חייב להכיל ${NAME_MIN_LENGTH} עד ${NAME_MAX_LENGTH} תווים`;
  }
  return undefined;
};

/** The message for a short description that is too long; nothing for a valid one. */
export const validateShortDescription = (value: string): string | undefined =>
  value.trim().length > SHORT_DESCRIPTION_MAX_LENGTH
    ? `התיאור הקצר יכול להכיל עד ${SHORT_DESCRIPTION_MAX_LENGTH} תווים`
    : undefined;

/** The message for a description that is too long; nothing for a valid one. */
export const validateDescription = (value: string): string | undefined =>
  value.trim().length > DESCRIPTION_MAX_LENGTH
    ? `התיאור יכול להכיל עד ${DESCRIPTION_MAX_LENGTH} תווים`
    : undefined;

/** The message for an image link that is too long or cannot be used; an empty one is fine. */
export const validateImageUrl = (value: string): string | undefined => {
  const trimmed = value.trim();
  if (trimmed === '') return undefined;
  if (trimmed.length > IMAGE_URL_MAX_LENGTH) {
    return `הקישור יכול להכיל עד ${IMAGE_URL_MAX_LENGTH} תווים`;
  }
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
  } catch {
    return 'נא להזין קישור תקין (http:// או https://)';
  }
  return undefined;
};

/** The message for a symbol that is empty or is not letters and digits; nothing for a valid one. */
export const validateBotSymbol = (value: string): string | undefined => {
  const trimmed = value.trim().toUpperCase();
  if (trimmed === '') return 'נא להזין את הסימבול הנסחר';
  if (trimmed.length < 3 || trimmed.length > 20 || !SYMBOL_PATTERN.test(trimmed)) {
    return 'הסימבול יכול להכיל רק אותיות לועזיות וספרות, לדוגמה BTCUSDT';
  }
  return undefined;
};

/** The message for a time frame that is empty or is not like 1m, 15m, 4h, 1D or 1W; nothing for a valid one. */
export const validateBotTimeframe = (value: string): string | undefined => {
  const trimmed = value.trim();
  if (trimmed === '') return 'נא להזין טווח זמן';
  if (trimmed.length < 2 || trimmed.length > 10 || !TIMEFRAME_PATTERN.test(trimmed)) {
    return 'הפורמט חייב להיות כמו 1m, 15m, 4h, 1D או 1W';
  }
  return undefined;
};
