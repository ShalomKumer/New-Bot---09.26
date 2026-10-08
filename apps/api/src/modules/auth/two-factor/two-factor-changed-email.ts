import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

export interface TwoFactorChangedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/** `setup`: someone proved the password and started; `enabled` / `disabled`: it changed. */
export type TwoFactorChange = 'setup' | 'enabled' | 'disabled';

const messages: Record<TwoFactorChange, { subject: string; lines: readonly string[] }> = {
  setup: {
    subject: 'התחילו להגדיר אימות דו-שלבי בחשבון שלך',
    lines: [
      'הוזנה הסיסמה של החשבון שלך והתחילה הגדרה של אימות דו-שלבי. עד שההגדרה תסתיים שום דבר לא השתנה.',
      'אם לא התחלת אותה, יש לשנות את הסיסמה מיד (אפשר עדיין לשנות אותה בלי קוד) ולפנות אלינו.',
    ],
  },
  enabled: {
    subject: 'האימות הדו-שלבי הופעל',
    lines: [
      'האימות הדו-שלבי הופעל בחשבון שלך, וכל ההתחברויות הקודמות נותקו.',
      'מעכשיו כל כניסה, שינוי סיסמה ואיפוס סיסמה ידרשו קוד מאפליקציית האימות.',
      'אם לא הפעלת אותו, יש לפנות אלינו מיד: ההפעלה נעשתה עם סיסמת החשבון, ושינוי סיסמה כבר לא יעזור בלי הקוד - את האימות מאפסים רק מהשרת.',
    ],
  },
  disabled: {
    subject: 'האימות הדו-שלבי כובה',
    lines: [
      'האימות הדו-שלבי כובה בחשבון שלך, וכל ההתחברויות הקודמות נותקו.',
      'מעכשיו הסיסמה לבדה מגינה על החשבון, ופעולות ניהול חסומות עד שתפעיל אותו מחדש.',
      'אם לא כיבית אותו, יש לבקש איפוס סיסמה מיד ולוודא שרק לך יש גישה לתיבת הדואר.',
    ],
  },
};

/**
 * Sent when two-factor authentication is started, turned on, or turned off. If the owner did not do
 * it, this email is how they find out - which is why each one says what to do about it.
 */
export const twoFactorChangedEmail = (
  to: TwoFactorChangedRecipient,
  change: TwoFactorChange,
): OutgoingEmail => {
  const { subject, lines } = messages[change];
  return {
    to: to.email,
    subject,
    text: [`שלום ${to.displayName},`, '', ...lines].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(to.displayName)},</p>`,
      ...lines.map((line) => `<p>${escapeHtml(line)}</p>`),
      '</div>',
    ].join('\n'),
  };
};
