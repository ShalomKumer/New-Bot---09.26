import type { BotState } from './botState.js';

// The words about a bot that two pages say: the bots page and the control panel of the home page. One place, so that the two
// cannot tell a person different things about the same bot. The words that only the bots page says stay in `pages/my-bots/botNotes.ts`.

/** What the pill of a bot says, by its state. A bot that trades nothing never reads "פעיל". */
export const BOT_STATE_WORDS: Readonly<Record<BotState, string>> = {
  running: 'פעיל',
  off: 'לא פעיל',
  'strategy-off': 'האסטרטגיה הושבתה',
  'no-link': 'אין קישוריות',
  disabled: 'מושבת',
};

/** The name shown for a bot whose strategy is gone from the catalog. */
export const UNKNOWN_STRATEGY_NAME = 'אסטרטגיה שהוסרה';

export const STRATEGY_OFF_NOTE =
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק.';

/** Said once over all the bots, when the site cannot reach one sub-account or more. */
export const LOST_LINK_SUMMARY =
  'האתר לא מצליח להתחבר לתת-חשבון אחד או יותר, ולכן הבוטים שלהם לא יכולים לפעול.';

/** Said once over all the bots, when a strategy that was switched off is active again: its bots stay off until their owners turn them on. */
export const STRATEGY_BACK_SUMMARY =
  'אסטרטגיה שהושבתה חזרה לפעילות. הבוטים שלה נשארו כבויים, ורק אתם יכולים להפעיל אותם.';
