import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

export interface PasswordChangedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * Sent after a password change - a reset, or a change made while signed in. If the owner did not
 * do it, this email is how they find out; it points at the reset, which works without the old
 * password.
 */
export const passwordChangedEmail = (to: PasswordChangedRecipient): OutgoingEmail => ({
  to: to.email,
  subject: 'הסיסמה שלך שונתה',
  text: [
    `שלום ${to.displayName},`,
    '',
    'הסיסמה של החשבון שלך שונתה הרגע, וכל ההתחברויות הקודמות נותקו.',
    'אם לא שינית אותה, יש לבקש איפוס סיסמה מחדש מיד, ולוודא שרק לך יש גישה לתיבת הדואר.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    '<p>הסיסמה של החשבון שלך שונתה הרגע, וכל ההתחברויות הקודמות נותקו.</p>',
    '<p>אם לא שינית אותה, יש לבקש איפוס סיסמה מחדש מיד, ולוודא שרק לך יש גישה לתיבת הדואר.</p>',
    '</div>',
  ].join('\n'),
});
