import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { durationWords } from '../../../platform/mail/letter/letter-words.js';
import { line } from '../../../platform/mail/letter/runs.js';

/**
 * To the account's own, verified address: the link that lets the signed-in account download a copy of its data (row 15 of
 * `docs/design/emails.md`). The mail names no data and no one - the link is worth nothing to a person who is not signed in to
 * that account, and the mail itself is how the owner learns that someone asked. No Or: the page of one's data has none.
 */
export const dataExportEmail = (
  to: string,
  url: string,
  minutes: number,
  expiresAt: Date,
): Letter => ({
  to,
  subject: 'הורדת עותק של המידע האישי שלך',
  preheader: `הקישור חד-פעמי ותקף ${durationWords(minutes)}, וצריך להיות מחוברים לחשבון.`,
  heading: 'הורדת עותק של המידע האישי',
  greet: null,
  lines: [
    line('התקבלה בקשה להוריד עותק של המידע האישי השמור בחשבון שלך.'),
    line(`כדי להוריד, יש ללחוץ על הכפתור בתוך ${String(minutes)} דקות, כשמחוברים לחשבון.`),
  ],
  action: { label: 'הורדת המידע שלי', url, kind: 'primary' },
  after: [
    line(
      'הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - המידע לא יימסר לאיש. כדאי אז להחליף סיסמה.',
    ),
  ],
  times: [{ kind: 'until', at: expiresAt }],
  reason: 'קיבלת את המייל כי התבקש עותק של המידע השמור בחשבון שלך.',
  or: null,
});
