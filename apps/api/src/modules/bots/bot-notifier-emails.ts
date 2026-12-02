import type { Letter } from '../../platform/mail/letter/letter.types.js';
import { line, singleLine, strong } from '../../platform/mail/letter/runs.js';

/** Who a strategy's mail goes to. */
export interface StrategyRecipient {
  readonly email: string;
  readonly displayName: string;
}

/** Said whenever a bot stops running: from then on the sub-account is the owner's to manage. */
export const MANAGE_YOURSELF =
  'מעתה האתר לא יבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';

/** Why both mails came. */
const BECAUSE_A_BOT = 'קיבלת את ההודעה כי יש לך בוט על האסטרטגיה הזו.';

/**
 * To a user whose bot was paused because an admin switched its strategy off (row 18 of `docs/design/emails.md`). A decision
 * about money, so the button is an outline one, the sub-account's care is in the note, and there is no Or. The strategy's
 * name is the operator's text: kept on one line and never markup.
 */
export const strategyDeactivatedEmail = (
  user: StrategyRecipient,
  strategyName: string,
  botsUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(strategyName);
  return {
    to: user.email,
    subject: `האסטרטגיה "${name}" הושבתה על ידי מנהל`,
    preheader: 'הבוט שלך עליה הופסק אוטומטית. ניהול תת-החשבון הוא באחריותך.',
    heading: 'האסטרטגיה הושבתה',
    greet: user.displayName,
    lines: [
      line('האסטרטגיה ', strong(`"${name}"`), ' הושבתה על ידי מנהל האתר ואינה פעילה יותר.'),
      line('היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק אוטומטית.'),
    ],
    note: line(MANAGE_YOURSELF),
    action: { label: 'לצפייה בבוטים שלי', url: botsUrl, kind: 'outline' },
    after: [line('הבוט נשאר ברשימה שלך, ואפשר לראות אותו או למחוק אותו.')],
    times: [{ kind: 'done', verb: 'הושבתה', at }],
    reason: BECAUSE_A_BOT,
    or: null,
  };
};

/**
 * To a user whose bot was paused with its strategy, now that the strategy is back (row 19); only the user can turn the bot on
 * again, and the outline button is not pushed (a decision about money, rule 28).
 */
export const strategyReactivatedEmail = (
  user: StrategyRecipient,
  strategyName: string,
  botsUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(strategyName);
  return {
    to: user.email,
    subject: `האסטרטגיה "${name}" חזרה לפעילות`,
    preheader: 'הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.',
    heading: 'האסטרטגיה חזרה לפעילות',
    greet: user.displayName,
    lines: [
      line('האסטרטגיה ', strong(`"${name}"`), ' חזרה לפעילות.'),
      line('הבוט שלך עליה נשאר כבוי, והאתר לא יפעיל אותו עד שתפעיל אותו בעצמך.'),
    ],
    note: line('כל עוד הוא כבוי, ניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.'),
    action: { label: 'להפעלת הבוט מחדש', url: botsUrl, kind: 'outline' },
    times: [{ kind: 'done', verb: 'חזרה', at }],
    reason: BECAUSE_A_BOT,
    or: null,
  };
};
