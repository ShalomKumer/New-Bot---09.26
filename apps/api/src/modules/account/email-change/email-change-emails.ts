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
 * To the OLD address, after the change: how the owner finds out if they did not do it. Sent only
 * when that address was verified - an unverified one may be a typo that belongs to a stranger.
 */
export const emailChangedEmail = (to: EmailChangeRecipient, newEmail: string): OutgoingEmail => ({
  to: to.email,
  subject: 'כתובת האימייל של החשבון שלך הוחלפה',
  text: [
    `שלום ${to.displayName},`,
    '',
    `כתובת האימייל של החשבון שלך הוחלפה הרגע ל-${newEmail}, וכל ההתחברויות הקודמות נותקו.`,
    'אם לא ביצעת את ההחלפה, ייתכן שמישהו אחר שולט בחשבון שלך. יש לפנות אלינו מיד.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    `<p>שלום ${escapeHtml(to.displayName)},</p>`,
    `<p>כתובת האימייל של החשבון שלך הוחלפה הרגע ל-<bdi>${escapeHtml(newEmail)}</bdi>, וכל ההתחברויות הקודמות נותקו.</p>`,
    '<p>אם לא ביצעת את ההחלפה, ייתכן שמישהו אחר שולט בחשבון שלך. יש לפנות אלינו מיד.</p>',
    '</div>',
  ].join('\n'),
});
