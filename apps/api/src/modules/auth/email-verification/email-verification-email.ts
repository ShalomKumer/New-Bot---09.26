import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { durationWords } from '../../../platform/mail/letter/letter-words.js';
import { line } from '../../../platform/mail/letter/runs.js';
import type { PublicUser } from '../auth.types.js';
import { EMAIL_VERIFICATION_TTL_HOURS } from './email-verification.constants.js';

/**
 * The mail with the single-use link that verifies the address. It is the first mail a person gets - the welcome - so it is the
 * one mail with a happy Or (`docs/design/emails.md`, row 1).
 */
export const verificationEmail = (user: PublicUser, url: string, expiresAt: Date): Letter => {
  const lasts = durationWords(EMAIL_VERIFICATION_TTL_HOURS * 60);
  return {
    to: user.email,
    subject: 'אימות כתובת האימייל שלך',
    preheader: `הקישור חד-פעמי ותקף ${lasts}. אם לא נרשמת, אפשר להתעלם מהמייל.`,
    heading: 'אימות כתובת האימייל',
    greet: user.displayName,
    lines: [line(`כדי לאמת את כתובת האימייל שלך, יש ללחוץ על הכפתור בתוך ${lasts}.`)],
    action: { label: 'אימות הכתובת', url, kind: 'primary' },
    after: [
      line('הקישור חד-פעמי ועובד רק כשמחוברים לחשבון שנרשם עם כתובת זו.'),
      line('אם לא נרשמת אצלנו, אפשר להתעלם מהודעה זו - החשבון לא יאומת בלעדיך.'),
    ],
    times: [{ kind: 'until', at: expiresAt }],
    reason: 'קיבלת את המייל כי נרשמו לאתר עם הכתובת הזו.',
    or: 'happy',
  };
};
