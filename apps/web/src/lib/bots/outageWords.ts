import { OUTAGE_RUN_BY_ITSELF_WITHIN_MS, type OutageOrderDelivery } from '@app/shared';

// The words about an exchange that is not working (docs/engine.md, ADR-7), said on the bot's page and on the home. A series can fail for more
// than one reason (no answer, or an exchange that answers its check and refuses orders), so the words say there is trouble with the connection
// and never that the exchange "does not answer". They name no interval of the check, because an exchange may ask to be left alone for longer,
// and an order that may have been sent is never said to be unsent.

/** "There is trouble with the connection to <exchange> since <moment>." The exchange and the moment go between and after these. */
export const OUTAGE_TROUBLE = 'יש תקלה בקשר עם';
export const OUTAGE_SINCE = 'מאז';
export const OUTAGE_STILL_CHECKING = 'אנחנו ממשיכים לבדוק את הקשר באופן אוטומטי.';

/** The exchange answers again and the orders that waited are being dealt with: "The connection to <exchange> is back, ...". */
export const RECOVERING_START = 'הקשר עם';
export const RECOVERING_REST =
  'חוזר, ואנחנו מטפלים עכשיו בפקודות שחיכו. בינתיים אי אפשר לאשר או לשלוח. רעננו את הדף כדי לראות מה עלה בגורלן.';

/** What is known of an order that waits: a `Record` over the closed list, so a value added to it fails the typecheck until it has words. */
export const DELIVERY_WORDS: Readonly<Record<OutageOrderDelivery, string>> = {
  not_sent: 'לא נשלחה',
  unknown: 'נשלחה, ועוד לא ידוע אם הבורסה קיבלה אותה',
};
export const FROM_ALERT_OF = 'מהתראה של';

const RUN_BY_ITSELF_HOURS = String(OUTAGE_RUN_BY_ITSELF_WITHIN_MS / (60 * 60 * 1000));

/** What happens to an automatic bot's order when the connection comes back. "May", because some orders wait for their owner anyway. */
export const AFTER_RETURN_AUTO = `כשהקשר יחזור, פקודה שעוד לא עברו ${RUN_BY_ITSELF_HOURS} שעות מההתראה שלה עשויה להישלח לבדה, ופקודה ישנה יותר תחכה להחלטה שלכם. התראה הפוכה שתגיע בינתיים תבטל פקודה שעוד לא נשלחה.`;

/** The same for a manual bot: nothing it approved runs by itself after this, and approving is closed meanwhile. */
export const AFTER_RETURN_MANUAL =
  'כשהקשר יחזור, פקודה שאישרתם ולא נשלחה תחכה שוב להחלטה שלכם. בינתיים אי אפשר לאשר הצעות.';

/** On the home: how many of the person's orders wait for the connection, whatever their bots. */
export const ordersWaitingFor = (count: number): string =>
  count === 1
    ? 'פקודה אחת שלכם מחכה שהקשר יחזור.'
    : `${String(count)} פקודות שלכם מחכות שהקשר יחזור.`;
