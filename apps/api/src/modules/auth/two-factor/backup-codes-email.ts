import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

export interface BackupCodesRecipient {
  readonly email: string;
  readonly displayName: string;
}

const render = (
  to: BackupCodesRecipient,
  subject: string,
  lines: readonly string[],
): OutgoingEmail => ({
  to: to.email,
  subject,
  text: [`שלום ${to.displayName},`, '', ...lines].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    ...lines.map((line) => `<p>${escapeHtml(line)}</p>`),
    '</div>',
  ].join('\n'),
});

/**
 * Sent each time a backup code is spent - the only way the owner learns that one was used by someone
 * else. Never holds a code.
 */
export const backupCodeUsedEmail = (to: BackupCodesRecipient, left: number): OutgoingEmail =>
  render(to, 'נעשה שימוש בקוד גיבוי בחשבון שלך', [
    'נעשה שימוש בקוד גיבוי כדי לאמת פעולה בחשבון שלך.',
    left === 0
      ? 'לא נשארו קודי גיבוי. כדאי ליצור סט חדש בעמוד החשבון.'
      : `נשארו ${left} קודי גיבוי. אפשר ליצור סט חדש בעמוד החשבון.`,
    'אם לא עשית זאת, יש לשנות את הסיסמה מיד ולפנות אלינו.',
  ]);

/** Sent when a new set replaces the old one: every code of the old set stopped working. */
export const backupCodesRenewedEmail = (to: BackupCodesRecipient): OutgoingEmail =>
  render(to, 'נוצר סט חדש של קודי גיבוי', [
    'נוצר סט חדש של קודי גיבוי לחשבון שלך, והקודים הישנים כבר לא תקפים.',
    'אם לא ביקשת זאת, יש לשנות את הסיסמה מיד ולפנות אלינו.',
  ]);
