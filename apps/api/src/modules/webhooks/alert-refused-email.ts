import type { WebhookRefusalReason } from '@app/shared';
import type { Letter, Line } from '../../platform/mail/letter/letter.types.js';
import { line, ltr, singleLine, strong } from '../../platform/mail/letter/runs.js';

/** Who the mail goes to: an active admin. */
export interface OperatorRecipient {
  readonly email: string;
  readonly displayName: string;
}

/**
 * The reasons the operator is mailed about: each one is about a strategy that exists. A refusal for an unknown key or for an
 * address that is not TradingView's says nothing about a strategy (and anyone can make those), so it is in the security log only.
 * The mail reads its words from this list, and the list is also the list of reasons that are mailed.
 */
const REASON_WORDS: Readonly<Partial<Record<WebhookRefusalReason, Line>>> = {
  wrong_secret: line('הסוד שבהתראה אינו הסוד של האסטרטגיה.'),
  strategy_not_active: line('האסטרטגיה אינה פעילה כרגע.'),
  symbol_mismatch: line('הסימבול שבהתראה אינו הסימבול של האסטרטגיה.'),
  alert_too_old: line('ההתראה הגיעה באיחור של יותר מחמש דקות.'),
  alert_in_future: line('השעה שבהתראה מקדימה את שעון האתר.'),
  invalid_alert: line(
    'ההודעה שבהתראה לא נראית כמו ההודעה שהאתר ביקש, למשל שדה חסר או ',
    ltr('placeholder'),
    ' ש-',
    ltr('TradingView'),
    ' לא מילא.',
  ),
};

/** The reasons the operator is mailed about. */
export const MAILED_REFUSAL_REASONS: readonly WebhookRefusalReason[] = Object.keys(
  REASON_WORDS,
) as WebhookRefusalReason[];

/** Whether a refusal with this reason is told to the operator by mail. */
export const isMailedReason = (reason: WebhookRefusalReason): boolean =>
  MAILED_REFUSAL_REASONS.includes(reason);

/**
 * To every active admin when an alert for a strategy that exists is refused (row 20 of `docs/design/emails.md`), at most
 * once an hour for each strategy. The security log link is an outline button: it asks for no step, since the alert may be a
 * stranger's. No Or, like the operator's other mails. The strategy's name is the operator's own text, kept on one line.
 */
export const alertRefusedEmail = (
  admin: OperatorRecipient,
  strategyName: string,
  reason: WebhookRefusalReason,
  auditUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(strategyName);
  const why = REASON_WORDS[reason];
  if (why === undefined) throw new Error(`No mail is written for the reason "${reason}"`);
  return {
    to: admin.email,
    subject: `התראה מ-TradingView נדחתה: "${name}"`,
    preheader: 'האות לא נרשם, ואף בוט לא קיבל אותו.',
    heading: 'התראה נדחתה',
    greet: admin.displayName,
    lines: [
      line('התראה של האסטרטגיה ', strong(`"${name}"`), ' הגיעה לאתר ונדחתה, והאות לא נרשם.'),
      [...line('הסיבה: '), ...why],
    ],
    note: line('האות לא נרשם, ולכן אף בוט של האסטרטגיה לא קיבל אותו ולא נשלחה פקודה.'),
    action: { label: 'לצפייה ביומן האבטחה', url: auditUrl, kind: 'outline' },
    after: [
      line(
        'אם זו התראה אמיתית של האסטרטגיה, תקנו את ההודעה בהתראה ב-',
        ltr('TradingView'),
        '. אם לא ציפיתם לה, אין צורך לעשות דבר.',
      ),
      line('עד שעה לא יישלח מייל נוסף על האסטרטגיה הזו.'),
    ],
    times: [{ kind: 'done', verb: 'נדחתה', at }],
    reason: 'קיבלת את ההודעה כי החשבון שלך הוא חשבון מנהל באתר.',
    or: null,
  };
};
