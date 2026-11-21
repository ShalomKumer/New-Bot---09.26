/** The words every mail shares (`docs/design/emails.md`): the letterhead, the footer and the line under a button. */

/** The working name, until the site is named (the letterhead and the footer). */
export const SITE_NAME = 'מסחר אוטומטי';

/** The greeting: by name, or "שלום," alone where the mail must name no one. */
export const greetingOf = (name: string | null): string =>
  name === null ? 'שלום,' : `שלום ${name},`;

/** Under every button: the link is also written in full. */
export const COPY_THE_LINK = 'אם הכפתור לא נפתח, אפשר להעתיק את הקישור לדפדפן:';

/** The footer's second line, in every mail. */
export const NEVER_ASKED = 'לעולם לא נבקש ממך במייל סיסמה, קוד אימות או מפתח של הבורסה.';

export const PRIVACY_LINK = { label: 'מדיניות הפרטיות', path: '/legal/privacy' } as const;
export const CONTACT_LINK = { label: 'יצירת קשר', path: '/contact' } as const;

/** The operator's details stay in brackets until they are real (iron rule L11): the one place to fill them in. */
export const OPERATOR_DETAILS = '[שם המפעיל וכתובתו - לפני ההשקה]';

/** The footer's last line: the site's name and the operator. */
export const OPERATOR_LINE = `${SITE_NAME} · ${OPERATOR_DETAILS}`;

/** The footer's first line of a security notice to the account's own address. */
export const BECAUSE_ACCOUNT =
  'קיבלת את ההודעה כי זו כתובת החשבון שלך. הודעות אבטחה על החשבון נשלחות תמיד.';

/** How long a link lasts, in words: "שעה", "24 שעות", "7 ימים", "15 דקות". */
export const durationWords = (minutes: number): string => {
  const days = minutes / (24 * 60);
  if (Number.isInteger(days) && days >= 2) return `${String(days)} ימים`;
  const hours = minutes / 60;
  if (Number.isInteger(hours)) return hours === 1 ? 'שעה' : `${String(hours)} שעות`;
  return `${String(minutes)} דקות`;
};

/** After a request that may be a stranger's: nothing happens without the link. */
export const IGNORE_IF_NOT_YOU = 'אם לא ביקשת זאת, אפשר להתעלם מהודעה זו - דבר לא ישתנה.';
