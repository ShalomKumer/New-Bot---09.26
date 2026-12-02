// The words the bots page says to the person, as data: one place to read them.

// Said by this page and by the home page's control panel too: they live in `lib/bots/botWords.ts`.
export { STRATEGY_OFF_NOTE, UNKNOWN_STRATEGY_NAME } from '../../lib/bots/botWords.js';

export const CONNECTIVITY_NOTE =
  'האתר לא מצליח להתחבר לתת-החשבון (ייתכן שהמפתח שונה, בוטל או שההרשאות הוסרו), ולכן הבוט לא יכול לפעול. בדקו את המפתח וההרשאות אצל הבורסה, או החליפו את המפתח של הבוט.';

/** The question before a delete (docs/design/trading.md, round 3): the title names the bot; the sentence about positions is the serious zone's. */
export const deleteTitle = (name: string): string => `למחוק את הבוט ${name}?`;
export const DELETE_BODY = 'תת-החשבון והמפתח שלו יימחקו מהאתר. מומלץ למחוק את המפתח גם בבורסה.';
export const DELETE_CONFIRM = 'מחיקת הבוט';

/** The question before turning a bot off: a thick outline and not red (red is for deleting only). */
export const switchOffTitle = (name: string): string => `להשבית את הבוט ${name}?`;
export const SWITCH_OFF_BODY = 'הבוט יפסיק לבצע עבורכם עסקאות עד שתפעילו אותו שוב.';
export const SWITCH_OFF_CONFIRM = 'השבתת הבוט';

/** Said beside a switch that is held because a form is open in the card. */
export const SWITCH_LOCKED_BY_FORM = 'המתג נעול עד שתסגרו את הטופס.';

/** Said after a key was replaced: the new one is stored, but only the exchange can cancel the old. */
export const KEY_REPLACED_NOTE = 'המפתח הוחלף. המפתח הישן עדיין תקף בבורסה - מחקו אותו שם.';

export const STRATEGY_BACK_NOTE =
  'האסטרטגיה חזרה לפעילות. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';

/** Said beside a bot the system stopped for its key, after the key was replaced: the new one is fine, and the bot stays off. */
export const KEY_BACK_NOTE = 'הבורסה מקבלת את המפתח החדש. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';

/** Said whenever a bot is not running: the site does not trade for them, so the sub-account is theirs. */
export const MANAGE_YOURSELF =
  'מעתה האתר לא מבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';
