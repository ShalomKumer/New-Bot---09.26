import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';

/**
 * To the account's own, verified address: the link that lets the signed-in account download a copy
 * of its data. The mail names no data and no one - the link is worth nothing to a person who is not
 * signed in to that account, and the mail itself is how the owner learns that someone asked.
 */
export const dataExportEmail = (to: string, url: string, minutes: number): OutgoingEmail => ({
  to,
  subject: 'הורדת עותק של המידע האישי שלך',
  text: [
    'שלום,',
    '',
    'התקבלה בקשה להוריד עותק של המידע האישי השמור בחשבון שלך.',
    `כדי להוריד, יש לפתוח את הקישור הבא בתוך ${String(minutes)} דקות, כשמחוברים לחשבון:`,
    url,
    '',
    'הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - המידע לא יימסר לאיש. כדאי אז להחליף סיסמה.',
  ].join('\n'),
  html: [
    '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
    '<p>שלום,</p>',
    '<p>התקבלה בקשה להוריד עותק של המידע האישי השמור בחשבון שלך.</p>',
    `<p>כדי להוריד, יש ללחוץ על הקישור הבא בתוך ${String(minutes)} דקות, כשמחוברים לחשבון:</p>`,
    `<p><a href="${escapeHtml(url)}">הורדת המידע שלי</a></p>`,
    '<p>הקישור חד-פעמי. אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - המידע לא יימסר לאיש. כדאי אז להחליף סיסמה.</p>',
    '</div>',
  ].join('\n'),
});
