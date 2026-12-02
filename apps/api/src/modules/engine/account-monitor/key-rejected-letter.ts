import type { Letter } from '../../../platform/mail/letter/letter.types.js';
import { line, singleLine, strong } from '../../../platform/mail/letter/runs.js';
import { MANAGE_YOURSELF } from '../../bots/bot-notifier-emails.js';

/** Who the mail goes to. */
export interface KeyRejectedRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * To the owner of a bot the system stopped because the exchange refused its key (row 21 of `docs/design/emails.md`). A decision about money, so
 * the button is an outline one, the care of the sub-account is in the note, and there is no Or. The strategy's name is the operator's text and
 * the account's label the owner's: each kept on one line and never markup. The mail says what happened and what the owner does; it never says
 * WHY the exchange refused, which only the exchange knows.
 */
export const keyRejectedEmail = (
  user: KeyRejectedRecipient,
  strategyName: string,
  accountLabel: string,
  botsUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(strategyName);
  return {
    to: user.email,
    subject: `הבוט על "${name}" הופסק בגלל המפתח של תת-החשבון`,
    preheader: 'הבוט לא יסחור עד שתחליף את המפתח ותפעיל אותו בעצמך.',
    heading: 'הבוט הופסק',
    greet: user.displayName,
    lines: [
      line(
        'בדיקת המפתח של תת-החשבון ',
        strong(`"${singleLine(accountLabel)}"`),
        ' נכשלה: הבורסה לא מקבלת אותו, או שההרשאות שלו או החשבון שלו כבר לא מתאימים למה שהאתר דורש. לכן הבוט שלך על האסטרטגיה ',
        strong(`"${name}"`),
        ' הופסק אוטומטית.',
      ),
      line('ייתכן שהמפתח נמחק או שההרשאות שלו שונו אצל הבורסה.'),
    ],
    note: line(MANAGE_YOURSELF),
    action: { label: 'לצפייה בבוטים שלי', url: botsUrl, kind: 'outline' },
    after: [
      line(
        'כדי להמשיך: בכרטיס הבוט לוחצים על "החלפת מפתח" ומזינים מפתח חדש של אותו תת-חשבון, ואז מפעילים את הבוט בעצמך. הבוט לא יופעל מעצמו.',
      ),
    ],
    times: [{ kind: 'done', verb: 'הופסק', at }],
    reason: 'קיבלת את ההודעה כי יש לך בוט באתר.',
    or: null,
  };
};
