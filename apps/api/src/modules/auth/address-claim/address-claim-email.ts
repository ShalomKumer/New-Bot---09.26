import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { IGNORE_IF_NOT_YOU } from '../../../platform/mail/letter/letter-words.js';
import { line } from '../../../platform/mail/letter/runs.js';

/**
 * To an address that someone tried to register with - or to reset the password of - while an account that never
 * verified it holds it (row 4 of `docs/design/emails.md`).
 * The mail names no account and no person - the one who asked may be a stranger - and says what the link
 * does, so the owner of the inbox knows what they are agreeing to. It says another account will be deleted, so Or is calm.
 */
export const addressClaimEmail = (
  to: string,
  url: string,
  minutes: number,
  expiresAt: Date,
): Letter => ({
  to,
  subject: 'פתיחת חשבון בכתובת הזו',
  preheader: 'הכתובת רשומה בחשבון שלא אומת. אם זה אתה, אפשר לפתוח חשבון חדש.',
  heading: 'פתיחת חשבון בכתובת הזו',
  greet: null,
  lines: [
    line('התקבלה בקשה בכתובת האימייל הזו (הרשמה, או איפוס סיסמה), אבל היא רשומה בחשבון שלא אומת.'),
    line(
      `אם זה אתה, יש ללחוץ על הכפתור בתוך ${String(minutes)} דקות, לבחור שם וסיסמה, ויפתח לך חשבון חדש על הכתובת הזו. החשבון שלא אומת יימחק, ומי שנרשם בו לא יוכל להמשיך להשתמש בו.`,
    ),
  ],
  action: { label: 'פתיחת חשבון', url, kind: 'primary' },
  after: [line(`הקישור חד-פעמי. ${IGNORE_IF_NOT_YOU}`)],
  times: [{ kind: 'until', at: expiresAt }],
  reason: 'קיבלת את המייל כי התקבלה בקשה באתר עם הכתובת הזו.',
  or: 'calm',
});
