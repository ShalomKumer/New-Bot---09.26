import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';
import { PASSWORD_RESET_TTL_MINUTES } from './password-reset.constants.js';

/** Who a mail goes to: the address, and the name it greets. */
export interface Recipient {
  readonly email: string;
  readonly displayName: string;
}

/** The mail with the single-use link that sets a new password (1 hour). */
export const resetEmail = (to: Recipient, url: string): OutgoingEmail => {
  const minutes = String(PASSWORD_RESET_TTL_MINUTES);
  return {
    to: to.email,
    subject: 'איפוס הסיסמה שלך',
    text: [
      `שלום ${to.displayName},`,
      '',
      `קיבלנו בקשה לאפס את הסיסמה של החשבון שלך. כדי לבחור סיסמה חדשה, יש לפתוח את הקישור הבא בתוך ${minutes} דקות:`,
      url,
      '',
      'הקישור חד-פעמי. אחרי שהסיסמה תשתנה, כל ההתחברויות הקיימות לחשבון ינותקו.',
      'אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו - הסיסמה הנוכחית ממשיכה לעבוד.',
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(to.displayName)},</p>`,
      `<p>קיבלנו בקשה לאפס את הסיסמה של החשבון שלך. כדי לבחור סיסמה חדשה, יש ללחוץ על הקישור הבא בתוך ${minutes} דקות:</p>`,
      `<p><a href="${escapeHtml(url)}">איפוס הסיסמה</a></p>`,
      '<p>הקישור חד-פעמי. אחרי שהסיסמה תשתנה, כל ההתחברויות הקיימות לחשבון ינותקו.</p>',
      '<p>אם לא ביקשת לאפס את הסיסמה, אפשר להתעלם מהודעה זו - הסיסמה הנוכחית ממשיכה לעבוד.</p>',
      '</div>',
    ].join('\n'),
  };
};

/** For an account that signs in with Google only: there is no password to reset, so no link. */
export const googleOnlyEmail = (to: Recipient, loginUrl: string): OutgoingEmail => ({
  to: to.email,
  subject: 'כניסה לחשבון שלך',
  text: [
    `שלום ${to.displayName},`,
    '',
    'ביקשו לאפס את הסיסמה של החשבון שלך, אבל החשבון הזה נכנס עם Google ואין לו סיסמה.',
    `כדי להיכנס, יש ללחוץ על "המשך עם Google" בדף הכניסה: ${loginUrl}`,
    '',
    'אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - לא השתנה דבר בחשבון.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    '<p>ביקשו לאפס את הסיסמה של החשבון שלך, אבל החשבון הזה נכנס עם Google ואין לו סיסמה.</p>',
    `<p>כדי להיכנס, יש ללחוץ על &quot;המשך עם Google&quot; <a href="${escapeHtml(loginUrl)}">בדף הכניסה</a>.</p>`,
    '<p>אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - לא השתנה דבר בחשבון.</p>',
    '</div>',
  ].join('\n'),
});
