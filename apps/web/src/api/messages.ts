import { ApiError, NetworkError } from './authClient.js';

const byCode: Readonly<Record<string, string>> = {
  INVALID_CREDENTIALS: 'האימייל או הסיסמה שגויים',
  ACCOUNT_LOCKED: 'יותר מדי ניסיונות כושלים. נסו שוב בעוד כמה דקות',
  ACCOUNT_SUSPENDED: 'החשבון מושעה. פנו אלינו לפרטים',
  EMAIL_TAKEN: 'כבר קיים חשבון עם האימייל הזה',
  VALIDATION_ERROR: 'חלק מהפרטים אינם תקינים',
  TOO_MANY_REQUESTS: 'יותר מדי בקשות. נסו שוב בעוד כמה דקות',
  UNAUTHORIZED: 'יש להתחבר כדי להמשיך',
  INVALID_VERIFICATION_TOKEN: 'הקישור אינו תקין או שפג תוקפו. בקשו קישור חדש',
  EMAIL_ALREADY_VERIFIED: 'האימייל כבר אומת',
  VERIFICATION_COOLDOWN: 'נשלח קישור לפני פחות מדקה. המתינו רגע ונסו שוב',
};

export const GENERIC_ERROR_MESSAGE = 'משהו השתבש. נסו שוב';
export const NETWORK_ERROR_MESSAGE = 'אין חיבור לשרת. בדקו את החיבור ונסו שוב';

/** A Hebrew sentence for whatever the API client threw. Never echoes server text. */
export const describeError = (error: unknown): string => {
  if (error instanceof NetworkError) return NETWORK_ERROR_MESSAGE;
  if (error instanceof ApiError) return byCode[error.code] ?? GENERIC_ERROR_MESSAGE;
  return GENERIC_ERROR_MESSAGE;
};
