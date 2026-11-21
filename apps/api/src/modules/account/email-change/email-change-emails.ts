import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import {
  BECAUSE_ACCOUNT,
  durationWords,
  IGNORE_IF_NOT_YOU,
} from '../../../platform/mail/letter/letter-words.js';
import { line, ltr, strong } from '../../../platform/mail/letter/runs.js';

export interface EmailChangeRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * To the NEW address: the link that finishes the change (row 5 of `docs/design/emails.md`). It names no one and no other
 * address - whoever types an address into the form may not own it, and this mail (which any verified account can have sent
 * to any address) must carry nothing of the account, not even its display name, which is free text.
 */
export const emailChangeConfirmEmail = (
  to: string,
  url: string,
  minutes: number,
  expiresAt: Date,
): Letter => ({
  to,
  subject: 'אישור החלפת כתובת האימייל',
  preheader: `הקישור חד-פעמי ותקף ${durationWords(minutes)}, ופועל רק בחשבון שביקש את ההחלפה.`,
  heading: 'אישור החלפת כתובת האימייל',
  greet: null,
  lines: [
    line('התקבלה בקשה להחליף את כתובת האימייל של חשבון אצלנו לכתובת זו.'),
    line(
      `כדי לאשר, יש ללחוץ על הכפתור בתוך ${String(minutes)} דקות, כשמחוברים לחשבון שביקש את ההחלפה.`,
    ),
  ],
  action: { label: 'אישור החלפת הכתובת', url, kind: 'primary' },
  after: [line(`הקישור חד-פעמי. ${IGNORE_IF_NOT_YOU}`)],
  times: [{ kind: 'until', at: expiresAt }],
  reason: 'קיבלת את המייל כי התבקשה החלפת כתובת בחשבון שהכתובת הזו הוזנה בו.',
  or: 'calm',
});

/**
 * To the OLD address, after the change (row 6): how the owner finds out if they did not do it - and the way back, an outline
 * button because it is a remedy. The link puts this address back, asks for a new password and ends every session; it needs
 * no sign-in, because whoever holds the account now is not the owner. Sent only when that address was verified - an
 * unverified one may be a typo that belongs to a stranger.
 */
export const emailChangedEmail = (
  to: EmailChangeRecipient,
  newEmail: string,
  undoUrl: string,
  days: number,
  changedAt: Date,
  undoExpiresAt: Date,
): Letter => ({
  to: to.email,
  subject: 'כתובת האימייל של החשבון שלך הוחלפה',
  preheader: `אם לא אתה ביצעת את ההחלפה, אפשר להחזיר את הכתובת בתוך ${String(days)} ימים.`,
  heading: 'כתובת האימייל של החשבון הוחלפה',
  greet: to.displayName,
  lines: [
    line(
      'כתובת האימייל של החשבון שלך הוחלפה הרגע ל-',
      ltr(newEmail),
      ', וכל ההתחברויות הקודמות נותקו.',
    ),
    line('אם ביצעת את ההחלפה, אין צורך לעשות דבר.'),
    line(
      strong('אם לא ביצעת אותה,'),
      ` ייתכן שמישהו אחר שולט בחשבון שלך. כדי להחזיר לחשבון את הכתובת הזו, לבחור סיסמה חדשה ולנתק את כולם, יש ללחוץ על הכפתור בתוך ${String(days)} ימים.`,
    ),
  ],
  action: { label: 'זו לא הייתי אני: החזרת הכתובת', url: undoUrl, kind: 'outline' },
  after: [
    line('הקישור חד-פעמי, ואין לשתף אותו עם אף אחד.'),
    line('אם החשבון מוגן באימות דו-שלבי ואין לך את הקוד, יש לפנות אלינו.'),
  ],
  times: [
    { kind: 'done', verb: 'הוחלפה', at: changedAt },
    { kind: 'until', at: undoExpiresAt },
  ],
  reason: BECAUSE_ACCOUNT,
  or: 'calm',
});

/**
 * To the address that was just taken off the account by an undo (row 7): it is told the account no longer has it. No button
 * and no token - this is the address the person who made the change controls.
 */
export const emailChangeUndoneEmail = (
  to: EmailChangeRecipient,
  restoredEmail: string,
  at: Date,
): Letter => ({
  to: to.email,
  subject: 'החלפת כתובת האימייל בחשבון בוטלה',
  preheader: 'החשבון חזר לכתובת הקודמת, ולכתובת הזו אין בו עוד גישה.',
  heading: 'החלפת הכתובת בוטלה',
  greet: to.displayName,
  lines: [
    line(
      'החלפת הכתובת בחשבון בוטלה: החשבון חזר לכתובת ',
      ltr(restoredEmail),
      ', ולכתובת הזו אין בו עוד גישה.',
    ),
  ],
  times: [{ kind: 'done', verb: 'בוטלה', at }],
  reason: 'קיבלת את ההודעה כי הכתובת הזו הייתה כתובת החשבון עד ההחזרה.',
  or: 'calm',
});
