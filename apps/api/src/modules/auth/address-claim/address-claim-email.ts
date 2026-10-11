import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

/**
 * To an address that someone tried to register with - or to reset the password of - while an account that never
 * verified it holds it.
 * The mail names no account and no person - the one who asked may be a stranger - and says what the link
 * does, so the owner of the inbox knows what they are agreeing to.
 */
export const addressClaimEmail = (to: string, url: string, minutes: number): OutgoingEmail => ({
  to,
  subject: 'פתיחת חשבון בכתובת הזו',
  text: [
    'שלום,',
    '',
    'התקבלה בקשה בכתובת האימייל הזו (הרשמה, או איפוס סיסמה), אבל היא רשומה בחשבון שלא אומת.',
    `אם זה אתה, פתח את הקישור הבא בתוך ${String(minutes)} דקות, בחר שם וסיסמה, ונפתח לך חשבון חדש על הכתובת הזו.`,
    'החשבון שלא אומת יימחק, ומי שנרשם בו לא יוכל להמשיך להשתמש בו:',
    url,
    '',
    'הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - דבר לא ישתנה.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    '<p>שלום,</p>',
    '<p>התקבלה בקשה בכתובת האימייל הזו (הרשמה, או איפוס סיסמה), אבל היא רשומה בחשבון שלא אומת.</p>',
    `<p>אם זה אתה, יש ללחוץ על הקישור הבא בתוך ${String(minutes)} דקות, לבחור שם וסיסמה, ויפתח לך חשבון חדש על הכתובת הזו. החשבון שלא אומת יימחק, ומי שנרשם בו לא יוכל להמשיך להשתמש בו:</p>`,
    `<p><a href="${escapeHtml(url)}">פתיחת חשבון בכתובת הזו</a></p>`,
    '<p>הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - דבר לא ישתנה.</p>',
    '</div>',
  ].join('\n'),
});
