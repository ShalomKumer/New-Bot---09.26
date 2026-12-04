import type { OrderSide } from '@app/shared';
import type { Letter, Line } from '../../platform/mail/letter/letter.types.js';
import { line, ltr, singleLine, strong } from '../../platform/mail/letter/runs.js';
import type { OrderHeldReason, OrderUnconfirmedReason } from './outbox-kinds.js';

/** Who an order's mail goes to: the bot's owner. */
export interface OrderMailRecipient {
  readonly email: string;
  readonly displayName: string;
}

/** What an order's mail says about the order: the owner's own words (the label), the operator's (the strategy) and the pair. */
export interface OrderMailFacts {
  readonly strategyName: string;
  readonly accountLabel: string;
  readonly symbol: string;
  readonly side: OrderSide;
}

/** Why both mails came. */
const BECAUSE_A_BOT = 'קיבלת את ההודעה כי יש לך בוט על האסטרטגיה הזו.';

const SIDE_WORDS: Readonly<Record<OrderSide, string>> = { buy: 'קנייה', sell: 'מכירה' };

/** Why an order waits for its owner, in our own words: never the exchange's. */
const HELD_REASON_WORDS: Readonly<Record<OrderHeldReason, Line>> = {
  too_old: line('ההתראה בת יותר מ-24 שעות, ולכן המערכת לא שולחת אותה מעצמה.'),
  exchange_failures: line('הבורסה לא ענתה לניסיונות החוזרים לשלוח אותה.'),
  owner_decides: line('ההחלטה לשלוח אותה היא שלך, והבורסה לא ענתה כשניסינו לשלוח.'),
  unwatched: line('המערכת לא עקבה אחרי הבורסה זמן מה, והפקודה כבר ישנה מדי כדי שתישלח מעצמה.'),
  key_rejected: line('הבורסה דחתה את המפתח של הבוט, ולכן הבוט נעצר.'),
};

/** What can be done with a waiting order. With a key the exchange refused, sending needs the key replaced and the bot turned on first. */
const HELD_AFTER_WORDS: Readonly<Record<'outage' | 'key', Line>> = {
  outage: line(
    'בכרטיס הבוט אפשר לשלוח את הפקודה או לוותר עליה. התראה חדשה של האסטרטגיה עשויה לסגור אותה, ואז היא לא תוצע יותר.',
  ),
  key: line(
    'כדי לשלוח אותה צריך להחליף את המפתח ולהפעיל את הבוט מחדש; לוותר עליה אפשר בכרטיס הבוט כבר עכשיו. התראה חדשה של האסטרטגיה עשויה לסגור אותה, ואז היא לא תוצע יותר.',
  ),
};

/** Why an order's result was never learned, in our own words: never the exchange's. */
const UNCONFIRMED_REASON_WORDS: Readonly<Record<OrderUnconfirmedReason, Line>> = {
  possible_trade: line(
    'הבורסה לא מצאה את הפקודה, אבל בתת-החשבון יש עסקה מאותו סוג מהזמן שבו נשלחה. ייתכן שזו היא.',
  ),
  could_not_ask: line('במשך שעה לא הצלחנו לברר בבורסה מה עלה בגורל הפקודה.'),
  still_open: line('אחרי שעה הבורסה עדיין הציגה את הפקודה כפתוחה, ולא ידוע מה עלה בגורלה.'),
};

/**
 * To the owner of a bot whose BUY ended because the sub-account had too few dollars (row 22 of `docs/design/emails.md`). Nothing was bought, the bot
 * goes on, and the order is final: the next alert is judged on its own. Said about money, so the button is an outline one and there is no Or. The
 * strategy's name is the operator's text and the label the owner's: each kept on one line and never markup. The words wait for the user's yes.
 */
export const buyFailedNoFundsEmail = (
  user: OrderMailRecipient,
  facts: OrderMailFacts,
  botUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(facts.strategyName);
  return {
    to: user.email,
    subject: `הקנייה של הבוט על "${name}" לא בוצעה: אין מספיק דולרים`,
    preheader: 'לא נקנה דבר, והבוט נשאר פועל.',
    heading: 'הקנייה לא בוצעה',
    greet: user.displayName,
    lines: [
      line(
        'הבוט שלך על האסטרטגיה ',
        strong(`"${name}"`),
        ' ניסה לקנות ',
        ltr(facts.symbol),
        ' בתת-החשבון ',
        strong(`"${singleLine(facts.accountLabel)}"`),
        ', ולא היו שם מספיק דולרים לקנייה.',
      ),
      line('לא נקנה דבר, והבוט נשאר פועל.'),
    ],
    note: line('הפקודה הזו לא תישלח שוב. ההתראה הבאה של האסטרטגיה תיבדק מחדש מול היתרה.'),
    action: { label: 'לצפייה בבוט', url: botUrl, kind: 'outline' },
    times: [{ kind: 'done', verb: 'נכשלה', at }],
    reason: BECAUSE_A_BOT,
    or: null,
  };
};

/**
 * To the owner of a bot with an order that was not sent and now waits for them (row 23): they send it or give it up on the bot's card. Said about
 * money, so the button is an outline one and the note says that a market order may fill at another price than the alert's. No Or. The words wait
 * for the user's yes.
 */
export const orderHeldEmail = (
  user: OrderMailRecipient,
  facts: OrderMailFacts,
  reason: OrderHeldReason,
  botUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(facts.strategyName);
  return {
    to: user.email,
    subject: `פקודה של הבוט על "${name}" מחכה להחלטה שלך`,
    preheader:
      reason === 'key_rejected'
        ? 'היא לא בוצעה, והבוט נעצר בגלל המפתח.'
        : 'היא לא נשלחה לבורסה. אפשר לשלוח אותה או לוותר עליה.',
    heading: 'פקודה מחכה לך',
    greet: user.displayName,
    lines: [
      line(
        `פקודת ${SIDE_WORDS[facts.side]} `,
        ltr(facts.symbol),
        ' של הבוט שלך על האסטרטגיה ',
        strong(`"${name}"`),
        ' בתת-החשבון ',
        strong(`"${singleLine(facts.accountLabel)}"`),
        // With a refused key the request may have reached the exchange (and been refused there): "not done" is true for every reason, "not sent" is not.
        reason === 'key_rejected'
          ? ' לא בוצעה, והיא מחכה להחלטה שלך.'
          : ' לא נשלחה לבורסה, והיא מחכה להחלטה שלך.',
      ),
      HELD_REASON_WORDS[reason],
    ],
    note: line('זו פקודת שוק: אם תשלח אותה, היא עלולה להתמלא במחיר שונה מזה שבהתראה.'),
    action: { label: 'לצפייה בבוט', url: botUrl, kind: 'outline' },
    after: [HELD_AFTER_WORDS[reason === 'key_rejected' ? 'key' : 'outage']],
    times: [{ kind: 'done', verb: 'נעצרה', at }],
    reason: BECAUSE_A_BOT,
    or: null,
  };
};

/**
 * To the owner of a bot with an order that was sent and whose result was never learned (row 24): it may have traded, so it is NOT sent again - a
 * second order could buy or sell twice - and its owner is told to look at the exchange. Said about money and positions, so the button is an outline
 * one, the note is the reason it is not sent again, and there is no Or. The record never says "no trade". The words were approved with the plan of
 * `feature/engine-unknown-outcome` (2026-12-04).
 */
export const orderUnconfirmedEmail = (
  user: OrderMailRecipient,
  facts: OrderMailFacts,
  reason: OrderUnconfirmedReason,
  botUrl: string,
  at: Date,
): Letter => {
  const name = singleLine(facts.strategyName);
  return {
    to: user.email,
    subject: `פקודה של הבוט על "${name}" אולי בוצעה: כדאי לבדוק בבורסה`,
    preheader: 'לא ידוע אם הפקודה בוצעה, ולכן היא לא תישלח שוב.',
    heading: 'כדאי לבדוק בבורסה',
    greet: user.displayName,
    lines: [
      line(
        `פקודת ${SIDE_WORDS[facts.side]} `,
        ltr(facts.symbol),
        ' של הבוט שלך על האסטרטגיה ',
        strong(`"${name}"`),
        ' בתת-החשבון ',
        strong(`"${singleLine(facts.accountLabel)}"`),
        ' נשלחה, ואנחנו לא יודעים אם היא בוצעה.',
      ),
      UNCONFIRMED_REASON_WORDS[reason],
    ],
    note: line('כדי לא לקנות או למכור פעמיים, היא לא תישלח שוב.'),
    action: { label: 'לצפייה בבוט', url: botUrl, kind: 'outline' },
    after: [line('אם הבוט פועל, ההתראה הבאה של האסטרטגיה תטופל כרגיל.')],
    times: [{ kind: 'done', verb: 'נעצרה', at }],
    reason: BECAUSE_A_BOT,
    or: null,
  };
};
