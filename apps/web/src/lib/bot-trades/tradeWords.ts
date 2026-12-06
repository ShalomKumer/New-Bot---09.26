import type { FailureKind, OrderSkipReason, OrderStatus } from '@app/shared';
import { orderOutcomeWords } from '../bots/proposalWords.js';

/**
 * Every sentence of the list of a bot's trades, in one place (docs/design/data-pages.md, "The bot page"). The words are the site's and never
 * the server's (S4). A row is an ORDER, as the exchange reported it - facts only (H1): no percent, no result, and no word that sounds like a gain
 * or a loss. An order whose outcome the site never learned (`unconfirmed`) is never said to have failed (ADR-9), and a figure that was not
 * recorded is words and never "0" (rule 25). A test scans every sentence here for those.
 */

export const TRADES_HEADING = 'העסקאות של הבוט';

/** Always on the section, in every state: what a row is, and that the closed result is a different thing computed apart. */
export const TRADES_FACTS =
  'כל שורה כאן היא פקודה אחת של הבוט, כפי שהבורסה דיווחה עליה. התוצאה הסגורה של הבוט מחושבת בנפרד, והיא אינה סכום של השורות.';

/** What the figures on a row are, and what they are not: before commissions, rounded for display only, the price as the exchange wrote it. */
export const TRADES_AMOUNTS_NOTE =
  'הכמויות והסכומים הם לפני עמלות, ומעוגלים לתצוגה בלבד. המחיר הממוצע מוצג כפי שהבורסה דיווחה עליו, בלי עיגול.';

export const TRADES_EMPTY = 'עוד אין פקודות של הבוט. כשהבוט יפעל על איתות, הפקודה תופיע כאן.';

/** The list is closed until the documents in force are accepted (the API answers `LEGAL_CONSENT_REQUIRED`); the link's words are the numbers'. */
export const TRADES_NEED_DOCUMENTS = 'רשימת הפקודות של הבוט נפתחת אחרי אישור המסמכים המעודכנים.';

// ---- The list ----

export const TRADES_LIST_LABEL = 'הפקודות של הבוט, מהחדשה לישנה';
export const SHOW_MORE_TRADES = 'הצגת עוד פקודות';

/** How many rows are shown, said by a status line so a screen reader hears it change. The API sends no total: the count is of the rows on the page. */
export const shownTrades = (shown: number): string =>
  shown === 1 ? 'מוצגת פקודה אחת' : `מוצגות ${String(shown)} פקודות`;

// ---- A row ----

/** The state of an order in a few words, for its flag. A `Record` over the list: a state added to it fails the typecheck until it has words. */
export const TRADE_STATUS_FLAG: Readonly<Record<OrderStatus, string>> = {
  pending: 'ממתינה לשליחה',
  submitted: 'נשלחה לבורסה',
  held: 'מחכה להחלטה',
  filled: 'בוצעה',
  partially_filled: 'בוצעה חלקית',
  rejected: 'נדחתה',
  failed: 'נכשלה',
  skipped: 'לא נשלחה',
  unconfirmed: 'לא ידוע אם בוצעה',
};

export const SIGNAL_AT_LABEL = 'האיתות התקבל:';
export const ENDED_AT_LABEL = 'הסתיימה:';
export const QUANTITY_LABEL = 'כמות:';
export const TOTAL_LABEL = 'סכום:';
export const AVERAGE_PRICE_LABEL = 'מחיר ממוצע:';

/** What a part fill is: the figures are those of the part that traded. */
export const PARTIAL_FILL_NOTE =
  'הבורסה מילאה רק חלק מהפקודה וסגרה אותה. הכמות והסכום הם של החלק שמולא.';

/** An order that traded but whose figures were not written (a row from before the coins were recorded): words, never a "0". */
export const FIGURES_NOT_RECORDED = 'הכמות והסכום של הפקודה לא נרשמו.';

/** The row was made on the other market than the bot's now: the words of the market follow (`NETWORK_WORDS`, the same the numbers use). */
export const OTHER_NETWORK = 'הפקודה נעשתה ברשת אחרת:';

/** The row was made for a sub-account the bot is no longer on: the label of that account follows. */
export const OTHER_ACCOUNT = 'הפקודה נעשתה בתת-חשבון אחר:';

/**
 * The sentence under an order's flag: what became of it, in the site's words. A filled order has none (its figures say it), a part fill says
 * what the figures are, and every other state - including a skip with its closed reason and a failure with its kind - is `orderOutcomeWords`.
 */
export const tradeStatusNote = (order: {
  readonly status: OrderStatus;
  readonly skipReason: OrderSkipReason | null;
  readonly failureKind: FailureKind | null;
}): string | null => {
  if (order.status === 'filled') return null;
  if (order.status === 'partially_filled') return PARTIAL_FILL_NOTE;
  return orderOutcomeWords(order);
};
