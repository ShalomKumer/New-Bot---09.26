// The words of the operator's panel on the page of one strategy, as data (docs/design/trading.md, round 4). The sentences of the
// three questions are the old panel's own; the one about open positions is new (the user's design asks for it in the serious zone's mark).

import type { BotStatus } from '@app/shared';

export const PANEL_TITLE = 'ניהול';
export const PANEL_STATUS = 'סטטוס';
export const PANEL_DETAILS = 'עריכת פרטים';
export const PANEL_SECRET = 'סוד ה-webhook';
export const PANEL_DELETE = 'מחיקת טיוטה';

/** The button that moves a strategy to its next state: the operator publishes, switches off, or switches back on (retiring stays an API act). */
export const statusActionLabel = (from: BotStatus, to: BotStatus): string =>
  to === 'paused' ? 'השבתה' : from === 'draft' ? 'פרסום' : 'הפעלה';

export const RETIRED_NOTE = 'אסטרטגיה שהוצאה משימוש אינה ניתנת לעריכה.';

export const switchOffTitle = (name: string): string => `להשבית את האסטרטגיה ${name}?`;
export const SWITCH_OFF_BODY =
  'הבוטים של כל המשתמשים על האסטרטגיה יופסקו אוטומטית והם יקבלו על כך מייל. כשתחזירו אותה לפעילות הבוטים יישארו כבויים, ורק המשתמשים יוכלו להפעיל אותם.';
export const SWITCH_OFF_CONSEQUENCE =
  'פוזיציות פתוחות של המשתמשים נשארות פתוחות בתתי-החשבון שלהם: האתר לא סוגר אותן.';
export const SWITCH_OFF_CONFIRM = 'השבתת האסטרטגיה';

export const ROTATE_TITLE = 'להחליף את סוד ה-webhook?';
export const ROTATE_BODY = 'הסוד הקודם יפסיק לעבוד מיד.';
export const ROTATE_CONFIRM = 'החלפת הסוד';
export const ROTATE_BUTTON = 'החלפת הסוד';
export const SECRET_ONCE = 'מוצג פעם אחת בלבד ולא ניתן לשחזר אותו - שמרו אותו עכשיו.';

// The message to paste in TradingView's alert (docs/engine.md, "The alert contract"): it carries the key and the secret, so it is shown
// once with the secret, and what the operator must know to make the alert work is said under it.
export const ALERT_MESSAGE_TITLE = 'ההודעה להדבקה בהתראה ב-TradingView';
export const ALERT_MESSAGE_HINT =
  'מדביקים אותה בתיבת ההודעה (Message) של ההתראה, בלי לשנות דבר. ההתראה חייבת להיות על אסטרטגיית Pine: בהתראה על אינדיקטור אין action, והאתר ידחה אותה.';
export const ALERT_MESSAGE_SECRET_WARNING =
  'ההודעה כוללת את הסוד, וכל מי שרואה את ההתראה ב-TradingView רואה אותו. אם יש חשש שהוא נחשף, החליפו את הסוד.';
export const COPY_SUBJECT_SECRET = 'הסוד';
export const COPY_SUBJECT_MESSAGE = 'ההודעה';

export const deleteTitle = (name: string): string => `למחוק את הטיוטה ${name}?`;
export const DELETE_BODY = 'הטיוטה תימחק לצמיתות והמזהה שלה ישתחרר.';
export const DELETE_CONFIRM = 'מחיקת הטיוטה';
