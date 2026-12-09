import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { line } from '../../../platform/mail/letter/runs.js';

/** Who the mail goes to: an active, verified admin. */
export interface InboxRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * To every active admin when something waits in the inbox (row 27 of `docs/design/emails.md`): a new message, or the person's answer
 * after the support's. It says THAT something waits and never WHAT: no text, no topic, no name and no address of the sender, so nothing a
 * person wrote leaves the site for an inbox the privacy policy does not yet name. The button is the one step the mail asks for - to read
 * and answer - so it is the orange one (rule 31); there is no Or, like the operator's other mails.
 */
export const contactWaitingEmail = (admin: InboxRecipient, inboxUrl: string, at: Date): Letter => ({
  to: admin.email,
  subject: 'פנייה חדשה מחכה לתשובה',
  preheader: 'מישהו כתב לאתר, והפנייה מחכה בתיבת הפניות.',
  heading: 'פנייה חדשה בתיבת הפניות',
  greet: admin.displayName,
  lines: [line('מישהו כתב לאתר, והפנייה מחכה בתיבת הפניות.')],
  action: { label: 'לתיבת הפניות', url: inboxUrl, kind: 'primary' },
  after: [
    line('הטקסט של הפנייה לא נשלח במייל, אלא נשאר באתר.'),
    line('פניות נוספות באותה שעה לא יישלחו במייל, וכולן מחכות בתיבת הפניות.'),
  ],
  times: [{ kind: 'done', verb: 'נכתבה', at }],
  reason: 'קיבלת את ההודעה כי החשבון שלך הוא חשבון מנהל באתר.',
  or: null,
});
