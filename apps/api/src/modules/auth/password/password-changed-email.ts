import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { BECAUSE_ACCOUNT } from '../../../platform/mail/letter/letter-words.js';
import { line, strong } from '../../../platform/mail/letter/runs.js';

export interface PasswordChangedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * Sent after a password change - a reset, or a change made while signed in (row 8 of `docs/design/emails.md`). If the owner
 * did not do it, this email is how they find out; its outline button goes to the reset, which works without the old password
 * and carries no secret.
 */
export const passwordChangedEmail = (to: PasswordChangedRecipient, at: Date): Letter => ({
  to: to.email,
  subject: 'הסיסמה שלך שונתה',
  preheader: 'כל ההתחברויות הקודמות נותקו. אם לא אתה שינית אותה, אפשר לאפס אותה עכשיו.',
  heading: 'הסיסמה של החשבון שונתה',
  greet: to.displayName,
  lines: [
    line('הסיסמה של החשבון שלך שונתה הרגע, וכל ההתחברויות הקודמות נותקו.'),
    line(
      strong('אם לא שינית אותה,'),
      ' יש לבקש איפוס סיסמה מחדש מיד, ולוודא שרק לך יש גישה לתיבת הדואר.',
    ),
  ],
  action: { label: 'איפוס הסיסמה', url: '/forgot-password', kind: 'outline' },
  times: [{ kind: 'done', verb: 'בוצע', at }],
  reason: BECAUSE_ACCOUNT,
  or: 'calm',
});
