import type { Letter, LetterAction, Line } from '../../../platform/mail/letter/letter.types.js';
import { BECAUSE_ACCOUNT } from '../../../platform/mail/letter/letter-words.js';
import { line, strong } from '../../../platform/mail/letter/runs.js';

export interface TwoFactorChangedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/** `setup`: someone proved the password and started; `enabled` / `disabled`: it changed. */
export type TwoFactorChange = 'setup' | 'enabled' | 'disabled';

interface TwoFactorWords {
  readonly subject: string;
  readonly preheader: string;
  readonly heading: string;
  readonly lines: readonly Line[];
  /** The verb of the time line: when it started, was turned on, was turned off. */
  readonly verb: string;
  readonly action?: LetterAction;
}

const messages: Record<TwoFactorChange, TwoFactorWords> = {
  setup: {
    subject: 'התחילו להגדיר אימות דו-שלבי בחשבון שלך',
    preheader: 'עד שההגדרה תסתיים שום דבר לא השתנה. אם לא התחלת אותה, שנה סיסמה.',
    heading: 'התחילו להגדיר אימות דו-שלבי',
    lines: [
      line(
        'הוזנה הסיסמה של החשבון שלך והתחילה הגדרה של אימות דו-שלבי. עד שההגדרה תסתיים שום דבר לא השתנה.',
      ),
      line(
        strong('אם לא התחלת אותה,'),
        ' יש לשנות את הסיסמה מיד (אפשר עדיין לשנות אותה בלי קוד) ולפנות אלינו.',
      ),
    ],
    verb: 'התחילה',
  },
  enabled: {
    subject: 'האימות הדו-שלבי הופעל',
    preheader: 'כל ההתחברויות הקודמות נותקו. אם לא אתה הפעלת אותו, פנה אלינו מיד.',
    heading: 'האימות הדו-שלבי הופעל',
    lines: [
      line('האימות הדו-שלבי הופעל בחשבון שלך, וכל ההתחברויות הקודמות נותקו.'),
      line('מעכשיו כל כניסה, שינוי סיסמה ואיפוס סיסמה ידרשו קוד מאפליקציית האימות.'),
      line(
        strong('אם לא הפעלת אותו,'),
        ' יש לפנות אלינו מיד: ההפעלה נעשתה עם סיסמת החשבון, ושינוי סיסמה כבר לא יעזור בלי הקוד - את האימות מאפסים רק מהשרת.',
      ),
    ],
    verb: 'הופעל',
  },
  disabled: {
    subject: 'האימות הדו-שלבי כובה',
    preheader: 'הסיסמה לבדה מגינה עכשיו על החשבון. אם לא אתה כיבית אותו, אפשר לאפס אותה.',
    heading: 'האימות הדו-שלבי כובה',
    lines: [
      line('האימות הדו-שלבי כובה בחשבון שלך, וכל ההתחברויות הקודמות נותקו.'),
      line('מעכשיו הסיסמה לבדה מגינה על החשבון, ופעולות ניהול חסומות עד שתפעיל אותו מחדש.'),
      line(
        strong('אם לא כיבית אותו,'),
        ' יש לבקש איפוס סיסמה מיד ולוודא שרק לך יש גישה לתיבת הדואר.',
      ),
    ],
    verb: 'כובה',
    action: { label: 'איפוס הסיסמה', url: '/forgot-password', kind: 'outline' },
  },
};

/**
 * Sent when two-factor authentication is started, turned on, or turned off (rows 10 to 12 of `docs/design/emails.md`). If
 * the owner did not do it, this email is how they find out - which is why each one says what to do about it, in bold.
 */
export const twoFactorChangedEmail = (
  to: TwoFactorChangedRecipient,
  change: TwoFactorChange,
  at: Date,
): Letter => {
  const words = messages[change];
  return {
    to: to.email,
    subject: words.subject,
    preheader: words.preheader,
    heading: words.heading,
    greet: to.displayName,
    lines: words.lines,
    ...(words.action === undefined ? {} : { action: words.action }),
    times: [{ kind: 'done', verb: words.verb, at }],
    reason: BECAUSE_ACCOUNT,
    or: 'calm',
  };
};
