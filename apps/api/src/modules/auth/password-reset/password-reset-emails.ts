import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { durationWords } from '../../../platform/mail/letter/letter-words.js';
import { line, ltr } from '../../../platform/mail/letter/runs.js';
import { PASSWORD_RESET_TTL_MINUTES } from './password-reset.constants.js';

/** Who a mail goes to: the address, and the name it greets. */
export interface Recipient {
  readonly email: string;
  readonly displayName: string;
}

/** Why both mails of a reset request came. */
const BECAUSE_RESET = 'קיבלת את המייל כי התבקש איפוס סיסמה לחשבון שנרשם עם הכתובת הזו.';

/** The mail with the single-use link that sets a new password (rows 2 of `docs/design/emails.md`); the one who asked may be a stranger, so Or is calm. */
export const resetEmail = (to: Recipient, url: string, expiresAt: Date): Letter => ({
  to: to.email,
  subject: 'איפוס הסיסמה שלך',
  preheader: `הקישור תקף ${durationWords(PASSWORD_RESET_TTL_MINUTES)}. אם לא ביקשת, הסיסמה הנוכחית ממשיכה לעבוד.`,
  heading: 'איפוס הסיסמה',
  greet: to.displayName,
  lines: [
    line(
      `קיבלנו בקשה לאפס את הסיסמה של החשבון שלך. כדי לבחור סיסמה חדשה, יש ללחוץ על הכפתור בתוך ${String(PASSWORD_RESET_TTL_MINUTES)} דקות.`,
    ),
  ],
  action: { label: 'איפוס הסיסמה', url, kind: 'primary' },
  after: [
    line('הקישור חד-פעמי. אחרי שהסיסמה תשתנה, כל ההתחברויות הקיימות לחשבון ינותקו.'),
    line('אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו - הסיסמה הנוכחית ממשיכה לעבוד.'),
  ],
  times: [{ kind: 'until', at: expiresAt }],
  reason: BECAUSE_RESET,
  or: 'calm',
});

/** For an account that signs in with Google only (row 3): there is no password to reset, so no secret - only the way to sign in. */
export const googleOnlyEmail = (to: Recipient, loginUrl: string, at: Date): Letter => ({
  to: to.email,
  subject: 'כניסה לחשבון שלך',
  preheader: 'אין סיסמה לאפס: נכנסים בלחיצה על "המשך עם Google".',
  heading: 'החשבון הזה נכנס עם Google',
  greet: to.displayName,
  lines: [
    line(
      'ביקשו לאפס את הסיסמה של החשבון שלך, אבל החשבון הזה נכנס עם ',
      ltr('Google'),
      ' ואין לו סיסמה.',
    ),
    line('כדי להיכנס, יש ללחוץ על "המשך עם Google" בדף הכניסה.'),
  ],
  action: { label: 'לדף הכניסה', url: loginUrl, kind: 'primary' },
  after: [line('אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - לא השתנה דבר בחשבון.')],
  times: [{ kind: 'done', verb: 'התבקש', at }],
  reason: BECAUSE_RESET,
  or: 'calm',
});
