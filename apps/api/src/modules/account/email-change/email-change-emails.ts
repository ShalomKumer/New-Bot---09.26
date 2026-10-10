import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

export interface EmailChangeRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * To the NEW address: the link that finishes the change. It names no one and no other address -
 * whoever types an address into the form may not own it, and this mail (which any verified account
 * can have sent to any address) must carry nothing of the account, not even its display name, which
 * is free text.
 */
export const emailChangeConfirmEmail = (
  to: string,
  url: string,
  minutes: number,
): OutgoingEmail => ({
  to,
  subject: 'אישור החלפת כתובת האימייל',
  text: [
    'שלום,',
    '',
    'התקבלה בקשה להחליף את כתובת האימייל של חשבון אצלנו לכתובת זו.',
    `כדי לאשר, יש לפתוח את הקישור הבא בתוך ${String(minutes)} דקות, כשמחוברים לחשבון שביקש את ההחלפה:`,
    url,
    '',
    'הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - דבר לא ישתנה.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    '<p>שלום,</p>',
    '<p>התקבלה בקשה להחליף את כתובת האימייל של חשבון אצלנו לכתובת זו.</p>',
    `<p>כדי לאשר, יש ללחוץ על הקישור הבא בתוך ${String(minutes)} דקות, כשמחוברים לחשבון שביקש את ההחלפה:</p>`,
    `<p><a href="${escapeHtml(url)}">אישור החלפת הכתובת</a></p>`,
    '<p>הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - דבר לא ישתנה.</p>',
    '</div>',
  ].join('\n'),
});

/**
 * To the OLD address, after the change: how the owner finds out if they did not do it - and the
 * way back. The link puts this address back, asks for a new password and ends every session; it
 * needs no sign-in, because whoever holds the account now is not the owner. Sent only when that
 * address was verified - an unverified one may be a typo that belongs to a stranger.
 */
export const emailChangedEmail = (
  to: EmailChangeRecipient,
  newEmail: string,
  undoUrl: string,
  days: number,
): OutgoingEmail => ({
  to: to.email,
  subject: 'כתובת האימייל של החשבון שלך הוחלפה',
  text: [
    `שלום ${to.displayName},`,
    '',
    `כתובת האימייל של החשבון שלך הוחלפה הרגע ל-${newEmail}, וכל ההתחברויות הקודמות נותקו.`,
    'אם ביצעת את ההחלפה, אין צורך לעשות דבר.',
    `אם לא ביצעת אותה, ייתכן שמישהו אחר שולט בחשבון שלך. כדי להחזיר לחשבון את הכתובת הזו, לבחור סיסמה חדשה ולנתק את כולם, יש לפתוח את הקישור הבא בתוך ${String(days)} ימים:`,
    undoUrl,
    '',
    'הקישור חד-פעמי, ואין לשתף אותו עם אף אחד.',
    'אם החשבון מוגן באימות דו-שלבי ואין לך את הקוד, יש לפנות אלינו.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    `<p>כתובת האימייל של החשבון שלך הוחלפה הרגע ל-<bdi>${escapeHtml(newEmail)}</bdi>, וכל ההתחברויות הקודמות נותקו.</p>`,
    '<p>אם ביצעת את ההחלפה, אין צורך לעשות דבר.</p>',
    `<p>אם לא ביצעת אותה, ייתכן שמישהו אחר שולט בחשבון שלך. כדי להחזיר לחשבון את הכתובת הזו, לבחור סיסמה חדשה ולנתק את כולם, יש ללחוץ על הקישור הבא בתוך ${String(days)} ימים:</p>`,
    `<p><a href="${escapeHtml(undoUrl)}">זו לא הייתי אני - החזרת הכתובת</a></p>`,
    '<p>הקישור חד-פעמי, ואין לשתף אותו עם אף אחד.</p>',
    '<p>אם החשבון מוגן באימות דו-שלבי ואין לך את הקוד, יש לפנות אלינו.</p>',
    '</div>',
  ].join('\n'),
});

/**
 * To the address that was just taken off the account by an undo: it is told the account no longer
 * has it. No link and no token - this is the address the person who made the change controls.
 */
export const emailChangeUndoneEmail = (
  to: EmailChangeRecipient,
  restoredEmail: string,
): OutgoingEmail => ({
  to: to.email,
  subject: 'החלפת כתובת האימייל בחשבון בוטלה',
  text: [
    `שלום ${to.displayName},`,
    '',
    `החלפת הכתובת בחשבון בוטלה: החשבון חזר לכתובת ${restoredEmail}, ולכתובת הזו אין בו עוד גישה.`,
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    `<p>החלפת הכתובת בחשבון בוטלה: החשבון חזר לכתובת <bdi>${escapeHtml(restoredEmail)}</bdi>, ולכתובת הזו אין בו עוד גישה.</p>`,
    '</div>',
  ].join('\n'),
});
