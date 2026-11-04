import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

export interface PasswordAddedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * Sent after a password is added to an account that signed in with Google only. If the owner did
 * not do it, this email is how they find out; it points at the reset, which works without the
 * password and ends every session.
 */
export const passwordAddedEmail = (to: PasswordAddedRecipient): OutgoingEmail => ({
  to: to.email,
  subject: 'נוספה סיסמה לחשבון שלך',
  text: [
    `שלום ${to.displayName},`,
    '',
    'הרגע נוספה סיסמה לחשבון שלך, שעד עכשיו נכנס רק עם Google. מעכשיו אפשר להתחבר גם עם כתובת המייל והסיסמה, וכל ההתחברויות הקודמות נותקו.',
    'אם לא עשית את זה, יש לבקש איפוס סיסמה מחדש מיד, ולוודא שרק לך יש גישה לחשבון ה-Google ולתיבת הדואר.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    '<p>הרגע נוספה סיסמה לחשבון שלך, שעד עכשיו נכנס רק עם Google. מעכשיו אפשר להתחבר גם עם כתובת המייל והסיסמה, וכל ההתחברויות הקודמות נותקו.</p>',
    '<p>אם לא עשית את זה, יש לבקש איפוס סיסמה מחדש מיד, ולוודא שרק לך יש גישה לחשבון ה-Google ולתיבת הדואר.</p>',
    '</div>',
  ].join('\n'),
});
