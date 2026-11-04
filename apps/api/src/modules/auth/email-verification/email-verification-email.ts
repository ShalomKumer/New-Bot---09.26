import { escapeHtml } from '../../../platform/mail/escape-html.js';
import type { OutgoingEmail } from '../../../platform/mail/mailer.js';
import type { PublicUser } from '../auth.types.js';
import { EMAIL_VERIFICATION_TTL_HOURS } from './email-verification.constants.js';

/** The mail with the single-use link that verifies the address (24 hours). */
export const verificationEmail = (user: PublicUser, url: string): OutgoingEmail => {
  const hours = String(EMAIL_VERIFICATION_TTL_HOURS);
  return {
    to: user.email,
    subject: 'אימות כתובת האימייל שלך',
    text: [
      `שלום ${user.displayName},`,
      '',
      `כדי לאמת את כתובת האימייל שלך, יש לפתוח את הקישור הבא בתוך ${hours} שעות:`,
      url,
      '',
      'הקישור חד-פעמי ועובד רק כשמחוברים לחשבון שנרשם עם כתובת זו.',
      'אם לא נרשמת אצלנו, אפשר להתעלם מהודעה זו - החשבון לא יאומת בלעדיך.',
    ].join('\n'),
    html: [
      '<div dir="rtl" style="font-family:sans-serif;line-height:1.6">',
      `<p>שלום ${escapeHtml(user.displayName)},</p>`,
      `<p>כדי לאמת את כתובת האימייל שלך, יש ללחוץ על הקישור הבא בתוך ${hours} שעות:</p>`,
      `<p><a href="${escapeHtml(url)}">אימות כתובת האימייל</a></p>`,
      '<p>הקישור חד-פעמי ועובד רק כשמחוברים לחשבון שנרשם עם כתובת זו.</p>',
      '<p>אם לא נרשמת אצלנו, אפשר להתעלם מהודעה זו - החשבון לא יאומת בלעדיך.</p>',
      '</div>',
    ].join('\n'),
  };
};
