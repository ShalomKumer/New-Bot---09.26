/**
 * Every sentence of a strategy's history of signals, in one place (docs/design/data-pages.md, "The strategy's page and its history", and rule
 * 26). The words are the site's and never the server's. The history is facts and nothing else (H1): when the site received an alert, what it
 * said and the price that came with it - no result, no percent, no word that sounds like a gain or a loss, and no promise. A test scans every
 * sentence here for those.
 */

export const HISTORY_HEADING = 'האיתותים של האסטרטגיה';

/** Always on the section, in every state: facts only, and that a past result says nothing about a future one (rule 26). */
export const HISTORY_FACTS =
  'כאן רק עובדות: מתי האתר קיבל איתות מהאסטרטגיה, מה הוא אמר ובאיזה מחיר. תוצאה שהייתה בעבר אינה אומרת דבר על העתיד.';

/** What the price on a row is, and what it is not: the market order of a bot may be filled at another price. */
export const HISTORY_PRICE_NOTE =
  'המחיר הוא זה שהגיע עם האיתות, לא המחיר שבו בוצעה הוראה. פקודת שוק עשויה להתמלא במחיר שונה.';

export const HISTORY_EMPTY = 'האסטרטגיה עוד לא שלחה איתותים. כשתשלח, הם יופיעו כאן.';

// ---- The counters ----

export const COUNTERS_LABEL = 'מספר האיתותים של האסטרטגיה';
export const TOTAL_LABEL = 'איתותים שנשלחו';
export const BUYS_LABEL = 'איתותי קנייה';
export const SELLS_LABEL = 'איתותי מכירה';
export const LAST_LABEL = 'האיתות האחרון';

// ---- The list ----

export const LIST_LABEL = 'האיתותים, מהחדש לישן';
export const PRICE_LABEL = 'מחיר האיתות:';
/** The pair of a signal that is not the pair the strategy has now (the operator can change it): the row says its own. */
export const PAIR_THEN = 'הזוג בזמן האיתות:';

/** How many rows are on the page of how many: said by a status line, so a screen reader hears it when it changes. */
export const shownCount = (shown: number, total: number): string =>
  `מוצגים ${String(shown)} מתוך ${String(total)}`;

export const SHOW_MORE = 'הצגת עוד איתותים';
