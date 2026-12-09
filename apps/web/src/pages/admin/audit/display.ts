import type { AuditAction } from '@app/shared';
import { AUDIT_ACTIONS } from '@app/shared';
import { labelOr } from '../../../lib/labels.js';

/**
 * Every action the log can hold, in words. A `Record` over the one list in `@app/shared`: an action added
 * there without its words here does not compile.
 */
export const AUDIT_ACTION_LABELS: Readonly<Record<AuditAction, string>> = {
  'account.address_released': 'שחרור כתובת שלא אומתה',
  'account.data_export': 'הורדת עותק מהמידע האישי',
  'account.data_export_request': 'בקשת עותק מהמידע האישי',
  'account.delete': 'מחיקת חשבון',
  'account.delete_request': 'בקשת מחיקת חשבון',
  'account.email_change': 'שינוי כתובת אימייל',
  'account.email_change_request': 'בקשת שינוי כתובת אימייל',
  'account.email_change_undo': 'ביטול שינוי כתובת אימייל',
  'account.end_device': 'ניתוק מכשיר',
  'account.password_add': 'הוספת סיסמה',
  'account.password_change': 'החלפת סיסמה',
  'account.rename': 'שינוי שם',
  'account.sign_out_others': 'ניתוק מכל המכשירים האחרים',
  'account.two_factor_backup_codes': 'קודי גיבוי חדשים',
  'account.two_factor_disable': 'כיבוי אימות דו-שלבי',
  'account.two_factor_enable': 'הפעלת אימות דו-שלבי',
  'account.two_factor_setup': 'התחלת הגדרת אימות דו-שלבי',
  'admin.audit_list': 'צפייה ביומן האבטחה',
  'admin.bot_numbers': 'צפייה במספרים של הבוטים של משתמש',
  'admin.consents_report': 'צפייה בדוח ההסכמות',
  'admin.message_handled': 'סימון פנייה כמטופלת',
  'admin.message_replied': 'תשובה בפנייה',
  'admin.message_view': 'צפייה בפנייה',
  'admin.messages_list': 'צפייה בתיבת הפניות',
  'admin.role_revoked': 'הסרת הרשאת מנהל על ידי המפעיל',
  'admin.two_factor_reset': 'איפוס אימות דו-שלבי על ידי המפעיל',
  'admin.user_view': 'צפייה בדף של משתמש',
  'admin.users_list': 'צפייה ברשימת המשתמשים',
  'auth.add_password_grant': 'אישור להוספת סיסמה',
  'auth.address_claim': 'תפיסת כתובת שלא אומתה',
  'auth.address_claim_request': 'בקשה לתפוס כתובת שלא אומתה',
  'auth.email_corrected': 'תיקון כתובת אימייל שגויה',
  'auth.email_verification_sent': 'שליחת קישור אימות',
  'auth.email_verified': 'אימות כתובת אימייל',
  'auth.google_linked': 'חיבור חשבון Google',
  'auth.google_login': 'כניסה עם Google',
  'auth.google_register': 'הרשמה עם Google',
  'auth.login': 'כניסה',
  'auth.logout': 'יציאה',
  'auth.password_reset': 'איפוס סיסמה',
  'auth.password_reset_requested': 'בקשת איפוס סיסמה',
  'auth.refresh_reuse_detected': 'שימוש חוזר באסימון התחברות',
  'auth.register': 'הרשמה',
  'auth.session_replaced': 'התחברות קודמת בדפדפן הסתיימה בכניסה חדשה',
  'auth.two_factor_challenge': 'סיסמה נכונה, ממתין לקוד דו-שלבי',
  'auth.two_factor_login': 'כניסה עם קוד דו-שלבי',
  'bot.connections_paused': 'השהיית בוטים של אסטרטגיה',
  'bot.create': 'יצירת אסטרטגיה',
  'bot.delete': 'מחיקת אסטרטגיה',
  'bot.rotate_secret': 'החלפת הסוד של אסטרטגיה',
  'bot.status_change': 'שינוי מצב אסטרטגיה',
  'bot.timeframes_saved': 'שמירת רשימת טווחי הזמן',
  'bot.update': 'עדכון אסטרטגיה',
  'connection.account_check': 'בדיקת חשבון בבורסה',
  'connection.account_rename': 'שינוי שם של חשבון בבורסה',
  'connection.account_switch': 'מעבר לחשבון אחר בבורסה',
  'connection.create': 'הפעלת בוט',
  'connection.delete': 'מחיקת בוט',
  'connection.key_rejected': 'הבורסה דחתה את המפתח',
  'connection.key_replace': 'החלפת מפתח בורסה',
  'connection.mode_change': 'שינוי מצב מסחר של בוט',
  'connection.order_failed': 'הוראת מסחר נכשלה',
  'connection.order_held': 'הוראה ממתינה לבעליה',
  'connection.order_unconfirmed': 'תוצאת הוראה לא אומתה',
  'connection.status_change': 'שינוי מצב בוט',
  'contact.message_sent': 'שליחת פנייה למפעיל',
  'contact.reply_sent': 'הודעה של הלקוח בפנייה',
  'guide.image_uploaded': 'העלאת תמונה למדריך',
  'guide.saved': 'שמירת מדריך',
  'legal.accept': 'אישור מסמכים',
  'order.dismiss': 'ויתור על הוראה ממתינה',
  'order.resume': 'חידוש הוראה ממתינה',
  'proposal.approve': 'אישור הצעת מסחר',
  'proposal.skip': 'דילוג על הצעת מסחר',
  'webhook.refused': 'התראה נדחתה',
};

/** The part of an action before the dot. */
type AuditArea = AuditAction extends infer Action
  ? Action extends `${infer Area}.${string}`
    ? Area
    : never
  : never;

/** The areas of the log, in the order the filter lists them. A `Record`: a new area needs its words. */
const AREA_LABELS: Readonly<Record<AuditArea, string>> = {
  auth: 'הרשמה וכניסה',
  account: 'החשבון',
  connection: 'בוטים וחשבונות בבורסה',
  bot: 'אסטרטגיות',
  proposal: 'הצעות מסחר',
  order: 'הוראות ממתינות',
  legal: 'מסמכים והסכמות',
  guide: 'מדריכי חיבור',
  contact: 'פניות למפעיל',
  webhook: 'התראות מ-TradingView',
  admin: 'פעולות מפעיל',
};
const AREA_ORDER: readonly AuditArea[] = [
  'auth',
  'account',
  'connection',
  'bot',
  'proposal',
  'order',
  'legal',
  'guide',
  'contact',
  'webhook',
  'admin',
];

export interface ActionGroup {
  readonly area: AuditArea;
  readonly label: string;
  readonly actions: readonly AuditAction[];
}

/** The area of an action: the part of its name before the dot. */
const areaOf = (action: AuditAction): AuditArea => action.split('.')[0] as AuditArea;

/** The actions of the filter, grouped by area, each group in the order of the list. */
export const ACTION_GROUPS: readonly ActionGroup[] = AREA_ORDER.map((area) => ({
  area,
  label: AREA_LABELS[area],
  actions: AUDIT_ACTIONS.filter((action) => areaOf(action) === area),
}));

/** An action this page has no words for (a newer API than this page) is shown as it came, never hidden. */
export const actionLabel = (action: string): string => labelOr(AUDIT_ACTION_LABELS, action);

export const OUTCOME_LABELS = { success: 'הצליח', failure: 'נכשל' } as const;

/** The words for what a log entry was about, when it is a kind the product writes. */
const TARGET_LABELS: Readonly<Record<string, string>> = {
  user: 'משתמש',
  bot: 'אסטרטגיה',
  connection: 'בוט',
  order: 'הוראה',
  guide: 'מדריך',
  timeframes: 'רשימת טווחי הזמן',
  contact_message: 'פנייה',
};
/** The kind of thing an entry was about, in words. */
export const targetLabel = (type: string): string => labelOr(TARGET_LABELS, type);
