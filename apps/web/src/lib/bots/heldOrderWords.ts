import type { ExchangeOutageState } from '@app/shared';

// The words about an order that waits for its owner after its exchange did not answer (docs/engine.md, ADR-7). An order is held for more than
// one reason (the exchange did not answer, nobody watched it for a while, or this order failed too often), so the words never say "the exchange
// did not answer" as the one reason. It has no time limit, and nothing is said to be sent: sending puts it back in the queue.

export const HELD_CARD_HEADING = 'פקודה שמחכה להחלטה שלכם';
export const HELD_WHY = 'הפקודה לא בוצעה בגלל תקלה בקשר עם הבורסה, והיא לא תישלח בלי החלטה שלכם.';
export const HELD_PRICE_NOTE = 'הפקודה היא פקודת שוק, והמילוי עשוי להיות במחיר שונה ממחיר האות.';
export const HELD_NO_LIMIT =
  'אין לה מועד תפוגה. היא תיסגר בלי להישלח אם יגיע אות חדש, או אם הבוט יושהה או ישתנה.';

export const HELD_SINCE = 'מחכה להחלטה מאז';

/** The flag on the row of a bot whose order waits. Its own words: a held order is not a proposal, and has no time limit. */
export const HELD_FLAG = 'פקודה מחכה לכם';

export const RESUME_LABEL = 'שליחת הפקודה עכשיו';
export const DISMISS_LABEL = 'ויתור על הפקודה';

export const RESUME_FAILED_PREFIX = 'השליחה לא בוצעה. ';
export const DISMISS_FAILED_PREFIX = 'הוויתור לא בוצע. ';

/** What stays on the page, and is said once, after a decision: the card it replaces is gone. Never "sent": the order is back in the queue. */
export const RESUMED_STATUS = 'ההחלטה התקבלה, והפקודה ממתינה לשליחה לבורסה';
export const DISMISSED_STATUS = 'ויתרתם על הפקודה. לא נשלח דבר';

/** Why sending is closed while the bot cannot trade; giving up never is. */
export const CANNOT_SEND_NOW = 'הבוט לא פעיל כרגע, ולכן אי אפשר לשלוח את הפקודה. אפשר לוותר עליה.';

/**
 * Why sending, and approving a proposal, are closed while the bot's exchange is not working: the API refuses both, in either state. A `Record`
 * over the closed list of states: while the connection comes back the words do not say there is no answer.
 */
export const OUTAGE_BLOCKS_SENDING: Readonly<Record<ExchangeOutageState, string>> = {
  down: 'יש כרגע תקלה בקשר עם הבורסה, ולכן אי אפשר לשלוח עכשיו. אפשר לרענן את הדף כדי לבדוק שוב, או לוותר על הפקודה.',
  recovering:
    'הקשר עם הבורסה חוזר, ועד שנסיים לטפל בפקודות שחיכו אי אפשר לשלוח. אפשר לרענן את הדף כדי לבדוק שוב, או לוותר על הפקודה.',
};
export const OUTAGE_BLOCKS_APPROVAL: Readonly<Record<ExchangeOutageState, string>> = {
  down: 'יש כרגע תקלה בקשר עם הבורסה, ולכן אי אפשר לאשר עכשיו. אפשר לרענן את הדף כדי לבדוק שוב, או לדלג על ההצעה.',
  recovering:
    'הקשר עם הבורסה חוזר, ועד שנסיים לטפל בפקודות שחיכו אי אפשר לאשר. אפשר לרענן את הדף כדי לבדוק שוב, או לדלג על ההצעה.',
};
