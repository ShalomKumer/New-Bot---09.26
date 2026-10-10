import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

/**
 * To the account's own, verified address: the link that lets the signed-in account delete itself. The mail
 * is how the owner learns that someone asked - the link is worth nothing to a person who is not signed in to
 * that account, and says what it does.
 */
export const deleteAccountEmail = (to: string, url: string, minutes: number): OutgoingEmail => ({
  to,
  subject: 'אישור מחיקת החשבון',
  text: [
    'שלום,',
    '',
    'התקבלה בקשה למחוק את החשבון שלך. המחיקה סופית ואי אפשר לבטל אותה.',
    `כדי להמשיך, יש לפתוח את הקישור הבא בתוך ${String(minutes)} דקות, כשמחוברים לחשבון, ולאשר שם:`,
    url,
    '',
    'הקישור חד-פעמי. אם לא ביקשת למחוק את החשבון, אל תפתחו אותו - החשבון לא יימחק. כדאי להחליף סיסמה.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    '<p>שלום,</p>',
    '<p>התקבלה בקשה למחוק את החשבון שלך. המחיקה סופית ואי אפשר לבטל אותה.</p>',
    `<p>כדי להמשיך, יש ללחוץ על הקישור הבא בתוך ${String(minutes)} דקות, כשמחוברים לחשבון, ולאשר שם:</p>`,
    `<p><a href="${escapeHtml(url)}">המשך למחיקת החשבון</a></p>`,
    '<p>הקישור חד-פעמי. אם לא ביקשת למחוק את החשבון, אל תפתחו אותו - החשבון לא יימחק. כדאי להחליף סיסמה.</p>',
    '</div>',
  ].join('\n'),
});

/**
 * After the account is gone. The site does not touch the exchange: a position that was open stays open, and
 * the key that was given to the bot still works there until the person removes it.
 */
export const accountDeletedEmail = (to: string): OutgoingEmail => ({
  to,
  subject: 'החשבון נמחק',
  text: [
    'שלום,',
    '',
    'החשבון שלך באתר נמחק, כולל הבוטים והמפתחות ששמרנו עבורם.',
    '',
    'חשוב: האתר לא סוגר פוזיציות ולא מבטל מפתחות בבורסה. אם נשארה פוזיציה פתוחה, היא נשארה פתוחה. כדאי להיכנס לבורסה, לסגור אותה, ולמחוק משם את מפתח ה-API שנתת לאתר.',
    '',
    'לפי מדיניות הפרטיות נשמרים אצלנו יומן האבטחה וראיות ההסכמה. אם לא אתם ביקשתם את המחיקה, פנו אלינו מיד.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    '<p>שלום,</p>',
    '<p>החשבון שלך באתר נמחק, כולל הבוטים והמפתחות ששמרנו עבורם.</p>',
    '<p><strong>חשוב:</strong> האתר לא סוגר פוזיציות ולא מבטל מפתחות בבורסה. אם נשארה פוזיציה פתוחה, היא נשארה פתוחה. כדאי להיכנס לבורסה, לסגור אותה, ולמחוק משם את מפתח ה-API שנתת לאתר.</p>',
    '<p>לפי מדיניות הפרטיות נשמרים אצלנו יומן האבטחה וראיות ההסכמה. אם לא אתם ביקשתם את המחיקה, פנו אלינו מיד.</p>',
    '</div>',
  ].join('\n'),
});
