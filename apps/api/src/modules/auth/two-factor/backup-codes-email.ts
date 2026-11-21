import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { BECAUSE_ACCOUNT } from '../../../platform/mail/letter/letter-words.js';
import { line, strong } from '../../../platform/mail/letter/runs.js';

export interface BackupCodesRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * Sent each time a backup code is spent - the only way the owner learns that one was used by someone else (row 13 of
 * `docs/design/emails.md`). Never holds a code.
 */
export const backupCodeUsedEmail = (to: BackupCodesRecipient, left: number, at: Date): Letter => ({
  to: to.email,
  subject: 'נעשה שימוש בקוד גיבוי בחשבון שלך',
  preheader:
    left === 0
      ? 'לא נשארו קודי גיבוי. אם לא אתה השתמשת בקוד, שנה סיסמה מיד.'
      : `נשארו ${String(left)} קודי גיבוי. אם לא אתה השתמשת בקוד, שנה סיסמה מיד.`,
  heading: 'נעשה שימוש בקוד גיבוי',
  greet: to.displayName,
  lines: [
    line('נעשה שימוש בקוד גיבוי כדי לאמת פעולה בחשבון שלך.'),
    line(
      left === 0
        ? 'לא נשארו קודי גיבוי. כדאי ליצור סט חדש בעמוד החשבון.'
        : `נשארו ${String(left)} קודי גיבוי. אפשר ליצור סט חדש בעמוד החשבון.`,
    ),
    line(strong('אם לא עשית זאת,'), ' יש לשנות את הסיסמה מיד ולפנות אלינו.'),
  ],
  times: [{ kind: 'done', verb: 'נעשה שימוש', at }],
  reason: BECAUSE_ACCOUNT,
  or: 'calm',
});

/** Sent when a new set replaces the old one: every code of the old set stopped working (row 14). */
export const backupCodesRenewedEmail = (to: BackupCodesRecipient, at: Date): Letter => ({
  to: to.email,
  subject: 'נוצר סט חדש של קודי גיבוי',
  preheader: 'הקודים הישנים כבר לא תקפים. אם לא ביקשת סט חדש, שנה סיסמה מיד.',
  heading: 'נוצר סט חדש של קודי גיבוי',
  greet: to.displayName,
  lines: [
    line('נוצר סט חדש של קודי גיבוי לחשבון שלך, והקודים הישנים כבר לא תקפים.'),
    line(strong('אם לא ביקשת זאת,'), ' יש לשנות את הסיסמה מיד ולפנות אלינו.'),
  ],
  times: [{ kind: 'done', verb: 'נוצר', at }],
  reason: BECAUSE_ACCOUNT,
  or: 'calm',
});
