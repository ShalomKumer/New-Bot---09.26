// The words the bots page says to the person, as data: one place to read them.

export const UNKNOWN_STRATEGY_NAME = 'אסטרטגיה שהוסרה';

export const STRATEGY_OFF_NOTE =
  'האסטרטגיה הושבתה על ידי מנהל ואינה פעילה יותר: היא לא שולחת אותות קנייה ומכירה, ולכן הבוט שלך עליה הופסק.';

export const CONNECTIVITY_NOTE =
  'האתר לא מצליח להתחבר לתת-החשבון (ייתכן שהמפתח שונה, בוטל או שההרשאות הוסרו), ולכן הבוט לא יכול לפעול. בדקו את המפתח וההרשאות אצל הבורסה, או החליפו את המפתח של הבוט.';

/** Said before a delete: the key goes from the site, but only the exchange can cancel it there. */
export const DELETE_NOTE =
  'למחוק את הבוט? תת-החשבון והמפתח שלו יימחקו מהאתר. מומלץ למחוק את המפתח גם בבורסה.';

/** Said after a key was replaced: the new one is stored, but only the exchange can cancel the old. */
export const KEY_REPLACED_NOTE = 'המפתח הוחלף. המפתח הישן עדיין תקף בבורסה - מחקו אותו שם.';

export const STRATEGY_BACK_NOTE =
  'האסטרטגיה חזרה לפעילות. הבוט שלך נשאר כבוי עד שתפעיל אותו בעצמך.';

/** Said whenever a bot is not running: the site does not trade for them, so the sub-account is theirs. */
export const MANAGE_YOURSELF =
  'מעתה האתר לא מבצע עבורך כניסות ויציאות מפוזיציות, וניהול תת-החשבון, כולל כל פוזיציה פתוחה, הוא באחריותך.';
