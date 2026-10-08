import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

export interface TwoFactorChangedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * Sent when two-factor authentication is turned on or off. If the owner did not do it, this email is
 * how they find out - which is why turning it off is the one that says what to do.
 */
export const twoFactorChangedEmail = (
  to: TwoFactorChangedRecipient,
  enabled: boolean,
): OutgoingEmail => {
  const lines = enabled
    ? [
        'האימות הדו-שלבי הופעל בחשבון שלך, וכל ההתחברויות הקודמות נותקו.',
        'מעכשיו כל כניסה, שינוי סיסמה ואיפוס סיסמה ידרשו קוד מאפליקציית האימות.',
        'אם לא הפעלת אותו, יש לשנות את הסיסמה מיד ולפנות אלינו.',
      ]
    : [
        'האימות הדו-שלבי כובה בחשבון שלך, וכל ההתחברויות הקודמות נותקו.',
        'מעכשיו הסיסמה לבדה מגינה על החשבון, ופעולות ניהול חסומות עד שתפעיל אותו מחדש.',
        'אם לא כיבית אותו, יש לבקש איפוס סיסמה מיד ולוודא שרק לך יש גישה לתיבת הדואר.',
      ];
  return {
    to: to.email,
    subject: enabled ? 'האימות הדו-שלבי הופעל' : 'האימות הדו-שלבי כובה',
    text: [`שלום ${to.displayName},`, '', ...lines].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(to.displayName)},</p>`,
      ...lines.map((line) => `<p>${escapeHtml(line)}</p>`),
      '</div>',
    ].join('\n'),
  };
};
