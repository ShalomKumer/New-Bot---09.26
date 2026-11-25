// The words only the bot's page says, as data: one place to read them. What it shares with the other pages is in `lib/bots/`
// (`botWords.ts`, `modeWords.ts`, `proposalWords.ts`); the notes about a bot that is stopped are the bots page's (`my-bots/botNotes.ts`).

/** The tab and the history say this and never the strategy's name: a name would stay on a shared device after sign-out (S9). */
export const BOT_PAGE_TITLE = 'הבוט';

/** The way back, above the heading. */
export const CRUMB_LABEL = 'מיקום באתר';
export const CRUMB = 'הבוטים שלי';

/** What an automatic bot's page says where a manual bot's proposal would be. */
export const AUTO_LINE = 'הבוט סוחר אוטומטית: כל אות הופך לפקודה בלי שתאשרו, ולכן אין כאן הצעות.';

/** A bot made before the choice existed: said honestly, with the way to choose. */
export const NO_MODE_NOTE =
  'לבוט הזה עוד לא נבחר מצב מסחר, ולכן הוא לא סוחר. אפשר לבחור ב"שינוי מצב המסחר", או למחוק אותו ולהתחיל מחדש.';

/** The approval is closed while the bot cannot trade; skipping never is (whoever says no is never refused). */
export const CANNOT_APPROVE_NOW = 'הבוט לא פעיל כרגע, ולכן אי אפשר לאשר את ההצעה. אפשר לדלג עליה.';

export const LAST_DECISION_HEADING = 'ההחלטה האחרונה';
export const LAST_DECISION_AT = 'בשעה';

/** After a decision whose result the page could not read again: it says so, and what to do. */
export const REFRESH_FAILED =
  'ההחלטה נשמרה, אבל לא הצלחנו לרענן את מצב ההצעות. רעננו את הדף כדי לראות מה קרה.';

/** Said to a screen reader after a decision (the card is gone by then): the same words as the status line. */
export const APPROVED_ANNOUNCEMENT = 'האישור התקבל, הפקודה ממתינה לשליחה לבורסה';
export const SKIPPED_ANNOUNCEMENT = 'דילגתם על ההצעה';

export const CARD_TIMES_LABEL = 'מועדי ההצעה';
