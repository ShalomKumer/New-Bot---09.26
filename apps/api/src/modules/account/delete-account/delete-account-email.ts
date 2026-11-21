import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { line, ltr, strong } from '../../../platform/mail/letter/runs.js';

/**
 * To the account's own, verified address: the link that lets the signed-in account delete itself (row 16 of
 * `docs/design/emails.md`). The mail is how the owner learns that someone asked - the link is worth nothing to a person who is
 * not signed in to that account, and says what it does. An outline button (an irreversible step: the page it opens has the
 * red one), and no Or.
 */
export const deleteAccountEmail = (
  to: string,
  url: string,
  minutes: number,
  expiresAt: Date,
): Letter => ({
  to,
  subject: 'אישור מחיקת החשבון',
  preheader: 'המחיקה סופית. אם לא ביקשת אותה, אל תפתחו את הקישור.',
  heading: 'אישור מחיקת החשבון',
  greet: null,
  lines: [
    line('התקבלה בקשה למחוק את החשבון שלך. ', strong('המחיקה סופית ואי אפשר לבטל אותה.')),
    line(
      `כדי להמשיך, יש ללחוץ על הכפתור בתוך ${String(minutes)} דקות, כשמחוברים לחשבון, ולאשר שם.`,
    ),
  ],
  action: { label: 'המשך למחיקת החשבון', url, kind: 'outline' },
  after: [
    line(
      'הקישור חד-פעמי. אם לא ביקשת למחוק את החשבון, אל תפתחו אותו - החשבון לא יימחק. כדאי להחליף סיסמה.',
    ),
  ],
  times: [{ kind: 'until', at: expiresAt }],
  reason: 'קיבלת את המייל כי התבקשה מחיקה של החשבון שלך.',
  or: null,
});

/**
 * After the account is gone (row 17). The site does not touch the exchange: a position that was open stays open, and the key
 * that was given to the bot still works there until the person removes it - said in the note, the serious zone's bar.
 */
export const accountDeletedEmail = (to: string, at: Date): Letter => ({
  to,
  subject: 'החשבון נמחק',
  preheader: 'האתר לא סוגר פוזיציות ולא מבטל מפתחות בבורסה: כדאי לבדוק שם.',
  heading: 'החשבון נמחק',
  greet: null,
  lines: [
    line('החשבון שלך באתר נמחק, כולל הבוטים והמפתחות ששמרנו עבורם.'),
    line(
      'לפי מדיניות הפרטיות נשמרים אצלנו יומן האבטחה וראיות ההסכמה. אם לא אתם ביקשתם את המחיקה, פנו אלינו מיד.',
    ),
  ],
  note: line(
    strong('חשוב:'),
    ' האתר לא סוגר פוזיציות ולא מבטל מפתחות בבורסה. אם נשארה פוזיציה פתוחה, היא נשארה פתוחה. כדאי להיכנס לבורסה, לסגור אותה, ולמחוק משם את מפתח ה-',
    ltr('API'),
    ' שנתת לאתר.',
  ),
  times: [{ kind: 'done', verb: 'נמחק', at }],
  reason: 'קיבלת את ההודעה כי זו הייתה כתובת החשבון שנמחק.',
  or: null,
});
