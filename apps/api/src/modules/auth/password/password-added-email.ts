import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { BECAUSE_ACCOUNT } from '../../../platform/mail/letter/letter-words.js';
import { line, ltr, strong } from '../../../platform/mail/letter/runs.js';

export interface PasswordAddedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * Sent after a password is added to an account that signed in with Google only (row 9 of `docs/design/emails.md`). If the
 * owner did not do it, this email is how they find out; its outline button goes to the reset, which works without the
 * password and ends every session.
 */
export const passwordAddedEmail = (to: PasswordAddedRecipient, at: Date): Letter => ({
  to: to.email,
  subject: 'נוספה סיסמה לחשבון שלך',
  preheader: 'מעכשיו אפשר להתחבר גם עם סיסמה. אם לא אתה הוספת אותה, אפשר לאפס אותה עכשיו.',
  heading: 'נוספה סיסמה לחשבון',
  greet: to.displayName,
  lines: [
    line(
      'הרגע נוספה סיסמה לחשבון שלך, שעד עכשיו נכנס רק עם ',
      ltr('Google'),
      '. מעכשיו אפשר להתחבר גם עם כתובת המייל והסיסמה, וכל ההתחברויות הקודמות נותקו.',
    ),
    line(
      strong('אם לא עשית את זה,'),
      ' יש לבקש איפוס סיסמה מחדש מיד, ולוודא שרק לך יש גישה לחשבון ה-',
      ltr('Google'),
      ' ולתיבת הדואר.',
    ),
  ],
  action: { label: 'איפוס הסיסמה', url: '/forgot-password', kind: 'outline' },
  times: [{ kind: 'done', verb: 'בוצע', at }],
  reason: BECAUSE_ACCOUNT,
  or: 'calm',
});
