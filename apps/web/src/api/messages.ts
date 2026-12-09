import { BotCheckUnreachableError } from './botCheckErrors.js';
import { ApiError, NetworkError } from './http.js';

/** A message to the operator that holds something shaped like a key: the page says so before it sends, and so does the API's answer. */
export const SECRET_IN_MESSAGE =
  'בהודעה יש רצף שנראה כמו מפתח או קוד סודי. מחקו אותו ושלחו שוב. אנחנו לא צריכים מפתחות וסיסמאות לעולם';

/** A thing the person or the operator asked for is not there (a deleted message, another's id): the same words for each. */
export const NOT_FOUND_MESSAGE = 'הפריט לא נמצא. ייתכן שנמחק בינתיים';

const byCode: Readonly<Record<string, string>> = {
  INVALID_CREDENTIALS: 'האימייל או הסיסמה שגויים',
  ACCOUNT_LOCKED: 'יותר מדי ניסיונות כושלים. נסו שוב בעוד כמה דקות',
  ACCOUNT_SUSPENDED: 'החשבון מושעה. פנו אלינו לפרטים',
  EMAIL_TAKEN: 'כבר קיים חשבון עם האימייל הזה',
  VALIDATION_ERROR: 'חלק מהפרטים אינם תקינים',
  TOO_MANY_REQUESTS: 'יותר מדי בקשות. נסו שוב בעוד כמה דקות',
  UNAUTHORIZED: 'יש להתחבר כדי להמשיך',
  INVALID_VERIFICATION_TOKEN: 'הקישור אינו תקין או שפג תוקפו. בקשו קישור חדש',
  INVALID_RESET_TOKEN: 'הקישור אינו תקין או שפג תוקפו. בקשו קישור חדש',
  INCORRECT_PASSWORD: 'הסיסמה הנוכחית שגויה',
  NO_PASSWORD: 'החשבון הזה נכנס עם Google ואין לו סיסמה',
  PASSWORD_ALREADY_SET: 'לחשבון הזה כבר יש סיסמה',
  REAUTH_REQUIRED: 'כדי להוסיף סיסמה צריך לאמת שוב את החשבון מול Google',
  CURRENT_DEVICE: 'זה המכשיר שמחובר עכשיו. כדי לצאת ממנו, התנתקו מהאתר',
  ACCOUNT_CHANGED: 'החשבון השתנה בזמן הפעולה (למשל באיפוס סיסמה). רעננו את הדף ונסו שוב',
  INVALID_TWO_FACTOR_CODE:
    'הקוד שגוי או שכבר שומש. נסו קוד נוכחי מהאפליקציה, או קוד גיבוי שלא שומש',
  TWO_FACTOR_CODE_REQUIRED: 'בחשבון הזה מופעל אימות דו-שלבי. יש להזין את הקוד מהאפליקציה',
  SIGN_IN_EXPIRED: 'ההתחברות פגה. יש להתחבר מחדש',
  TWO_FACTOR_REQUIRED: 'כדי להשתמש בפעולות ניהול יש להפעיל אימות דו-שלבי בחשבון',
  TWO_FACTOR_ALREADY_ON: 'האימות הדו-שלבי כבר מופעל בחשבון',
  TWO_FACTOR_NOT_ON: 'האימות הדו-שלבי אינו מופעל בחשבון',
  TWO_FACTOR_SETUP_EXPIRED: 'ההגדרה פגה. התחילו אותה מחדש',
  EMAIL_ALREADY_VERIFIED: 'האימייל כבר אומת',
  VERIFICATION_COOLDOWN: 'נשלח קישור לפני פחות מדקה. המתינו רגע ונסו שוב',
  INVALID_EMAIL_CHANGE_TOKEN:
    'הקישור אינו תקין או שפג תוקפו. ודאו שאתם מחוברים לחשבון שביקש את ההחלפה, או בקשו החלפה מחדש',
  INVALID_EMAIL_CHANGE_UNDO_TOKEN: 'הקישור אינו תקין, שפג תוקפו, או שכבר נעשה בו שימוש',
  EMAIL_CHANGE_COOLDOWN: 'נשלח קישור לפני פחות מדקה. המתינו רגע ונסו שוב',
  INVALID_DATA_EXPORT_TOKEN:
    'הקישור אינו תקין, שפג תוקפו או שכבר נעשה בו שימוש. ודאו שאתם מחוברים לחשבון שביקש את המידע, או בקשו קישור חדש',
  DATA_EXPORT_COOLDOWN: 'נשלח קישור לפני פחות מדקה. המתינו רגע ונסו שוב',
  INVALID_DELETE_ACCOUNT_TOKEN:
    'הקישור אינו תקין, שפג תוקפו או שכבר נעשה בו שימוש. ודאו שאתם מחוברים לחשבון שביקש את המחיקה, או בקשו קישור חדש',
  DELETION_IN_PROGRESS:
    'החשבון נסגר והמחיקה תושלם בקרוב. אין צורך בפעולה נוספת מצדכם, ואי אפשר להתחבר אליו יותר',
  DELETE_ACCOUNT_COOLDOWN: 'נשלח קישור לפני פחות מדקה. המתינו רגע ונסו שוב',
  ADMIN_ACCOUNT_NOT_DELETABLE:
    'חשבון מנהל אי אפשר למחוק מכאן. יש לבקש מהמפעיל להסיר קודם את ההרשאה',
  EMAIL_CHANGE_UNDO_PENDING:
    'כתובת האימייל של החשבון הוחלפה לאחרונה. אפשר יהיה למחוק את החשבון כשיעבור הזמן שבו אפשר לבטל את ההחלפה (עד 7 ימים)',
  INVALID_ADDRESS_CLAIM_TOKEN:
    'הקישור אינו תקין, שפג תוקפו או שכבר נעשה בו שימוש. אפשר לבקש קישור חדש בהרשמה עם אותה כתובת',
  EMAIL_NOT_SENT: 'לא הצלחנו לשלוח את האימייל. נסו שוב בעוד רגע',
  LEGAL_VERSION_OUTDATED:
    'המסמכים עודכנו מאז שהדף נטען. רעננו את הדף, קראו את הנוסח העדכני ונסו שוב',
  LEGAL_CONSENT_REQUIRED: 'כדי להמשיך יש לאשר את תנאי השימוש ואת מדיניות הפרטיות',
  CONTACT_LOOKS_LIKE_SECRET: SECRET_IN_MESSAGE,
  // The conversation with the support (docs/design/support-thread.md). Each code has its own words: the two 429s and the two 503s of
  // these routes mean different things, and the page decides what to do from the code, never from the status.
  CONTACT_DAILY_LIMIT: 'הגעתם למגבלת ההודעות להיום. אפשר לכתוב שוב מחר',
  REPLY_NOT_RECORDED:
    'התשובה לא נשלחה, כי אי אפשר היה לרשום אותה ביומן האבטחה. מה שכתבתם נשאר בתיבה, אפשר לנסות שוב',
  CONTACT_THREAD_CLOSED: 'הפנייה טופלה בינתיים, ולכן אי אפשר לכתוב בה',
  CONTACT_NO_THREAD:
    'לפנייה הזו אין שיחה באתר: היא נשלחה בלי חשבון, או שהחשבון כבר נמחק. אפשר להשיב רק במייל',

  // bots-connections
  EMAIL_NOT_VERIFIED: 'יש לאמת את כתובת האימייל כדי להמשיך',
  BOT_KEY_TAKEN: 'כבר קיימת אסטרטגיה עם המזהה הזה',
  SYMBOL_NOT_LISTED:
    'הבורסה לא סוחרת כרגע בסימבול הזה, ולכן שום דבר לא השתנה. בדקו את שם הסימבול אות באות, תקנו ושמרו',
  BOT_RETIRED: 'האסטרטגיה הזו הוצאה משימוש ולא ניתן לערוך אותה',
  BOT_NOT_DRAFT: 'אפשר למחוק רק אסטרטגיה שעדיין בטיוטה',
  BOT_NOT_ACTIVE: 'האסטרטגיה אינה פעילה כרגע, ולכן אי אפשר להפעיל עליה בוט',
  INVALID_STATUS_TRANSITION: 'לא ניתן לעבור למצב הזה מהמצב הנוכחי',
  STATUS_CHANGED_CONCURRENTLY: 'מצב הבוט השתנה בינתיים. בדקו אותו ונסו שוב',
  NOT_FOUND: NOT_FOUND_MESSAGE,
  SERVICE_UNAVAILABLE: 'השירות אינו זמין כרגע. נסו שוב מאוחר יותר',
  EXCHANGE_KEY_REJECTED: 'הבורסה דחתה את המפתח שסופק',
  WITHDRAWAL_PERMISSION_DETECTED:
    'המפתח מאפשר משיכת כספים ולכן נדחה. יש ליצור מפתח ללא הרשאת משיכה',
  KEY_TOO_BROAD:
    'למפתח יש הרשאות מעבר למסחר בשוק הספוט, ולכן נדחה. יש ליצור מפתח עם הרשאת מסחר ספוט בלבד',
  KEY_NOT_IP_RESTRICTED:
    'המפתח אינו מוגבל לכתובת ה-IP של האתר, ולכן נדחה. יש להגביל אותו לכתובת הזו אצל הבורסה',
  REAL_MONEY_NOT_ALLOWED: 'החיבור לבורסה האמיתית אינו פתוח לחשבון הזה',
  REAL_MONEY_TWO_FACTOR_REQUIRED: 'כדי להתחבר לבורסה האמיתית יש להפעיל קודם אימות דו-שלבי',
  REAL_MONEY_PROOF_REQUIRED: 'החיבור לבורסה האמיתית דורש את הסיסמה ואת קוד האימות הדו-שלבי',
  EXCHANGE_ACCOUNT_TAKEN: 'תת-החשבון הזה כבר מחובר לאתר',
  EXCHANGE_ACCOUNT_NOT_USABLE: 'חשבון הבורסה אינו תקין כרגע. בדקו את פרטי החיבור אצל הבורסה',
  EXCHANGE_ACCOUNT_MISMATCH:
    'המפתח הזה שייך לתת-חשבון אחר. יש להזין מפתח של אותו תת-חשבון שהבוט פועל עליו',
  EXCHANGE_NOT_SUPPORTED_BY_BOT: 'הבורסה הזו אינה נתמכת על ידי האסטרטגיה',
  SAME_EXCHANGE_ACCOUNT:
    'המפתח הזה שייך לתת-החשבון שהבוט כבר פועל עליו. כדי להחליף רק את המפתח, השתמשו ב"החלפת מפתח" בכרטיס הבוט',
  SIGNAL_IN_PROGRESS:
    'הבוט מבצע כרגע פעולה לפי אות מהאסטרטגיה, ולכן ההחלפה עוד לא בוצעה. המתינו רגע ולחצו שוב',
  ACCOUNT_CHANGED_CONCURRENTLY:
    'חשבון המסחר של הבוט השתנה בינתיים (למשל בלשונית אחרת). בדקו מה מחובר עכשיו ונסו שוב',
  ALREADY_CONNECTED_TO_BOT: 'כבר יש לכם בוט על האסטרטגיה הזו',

  // manual mode: each code has its own words, because the page decides what to do from the code and never from the status
  PROPOSAL_NOT_WAITING:
    'ההצעה כבר לא ממתינה: ההחלטה נעשתה בינתיים (אולי בלשונית אחרת), או שאות חדש סגר אותה. לא נשלח דבר ממה שניסיתם עכשיו',
  PROPOSAL_NOT_TRADABLE:
    'הבוט לא יכול לסחור בהצעה הזו כרגע (הוא הושהה, הועבר לחשבון אחר או שהמפתח נדחה). לא נשלח דבר',
  PROPOSAL_NOT_RECORDED: 'ההחלטה לא בוצעה, כי אי אפשר היה לרשום אותה ביומן האבטחה. אפשר לנסות שוב',
  EXCHANGE_NOT_ANSWERING:
    'יש כרגע תקלה בקשר עם הבורסה, ולכן לא נשלח דבר ושום דבר לא השתנה. אפשר לנסות שוב כשהקשר איתה יחזור לסדרו',
  HELD_ORDER_NOT_WAITING: 'הפקודה כבר לא מחכה להחלטה. רעננו את העמוד כדי לראות מה עלה בגורלה',
  HELD_ORDER_NOT_TRADABLE: 'הבוט לא יכול לבצע את הפקודה כרגע, ולכן לא נשלח דבר',
  HELD_ORDER_SUPERSEDED: 'הגיע אות חדש מאז, ולכן הפקודה הזאת כבר לא רלוונטית. לא נשלח דבר',
  ORDER_DECISION_NOT_RECORDED:
    'ההחלטה לא בוצעה, כי אי אפשר היה לרשום אותה ביומן האבטחה. אפשר לנסות שוב',
  MODE_UNCHANGED: 'הבוט כבר במצב הזה',
  MODE_CHANGED_CONCURRENTLY: 'מצב הבוט השתנה בינתיים. בדקו אותו ונסו שוב',
  MODE_CHANGE_NOT_RECORDED:
    'המצב לא שונה, כי אי אפשר היה לרשום את השינוי ביומן האבטחה. אפשר לנסות שוב',

  // The check that keeps bots out of the public forms (docs/bot-check.md). A server that could not ask Cloudflare says the same words
  // whatever the cause, and never that the person failed.
  BOT_CHECK_FAILED: 'בדיקת האבטחה לא עברה. נסו שוב',
  BOT_CHECK_UNAVAILABLE: 'בדיקת האבטחה לא זמינה כרגע. נסו שוב בעוד כמה דקות',

  // connection guide
  GUIDE_VERSION_CONFLICT: 'המדריך שונה בינתיים על ידי מישהו אחר. טענו אותו מחדש ונסו שוב',
  GUIDE_IMAGE_UNKNOWN: 'אחת התמונות במדריך כבר לא קיימת. הוסיפו אותה מחדש',
  UNSUPPORTED_IMAGE_TYPE: 'אפשר להעלות רק תמונות PNG, JPEG או WebP',
  UNSUPPORTED_MEDIA_TYPE: 'אפשר להעלות רק תמונות PNG, JPEG או WebP',
};

export const GENERIC_ERROR_MESSAGE = 'משהו השתבש. נסו שוב';
/** The operator asked for a person who is not there (a mistyped id, or an account that was deleted since). */
export const ADMIN_USER_NOT_FOUND_MESSAGE = 'המשתמש לא נמצא. ייתכן שהחשבון נמחק';
export const NETWORK_ERROR_MESSAGE = 'אין חיבור לשרת. בדקו את החיבור ונסו שוב';
/** The check could not run in this browser at all: nothing was sent. A blocker or the network is the likeliest reason, so the words say so. */
export const BOT_CHECK_UNREACHABLE_MESSAGE =
  'לא הצלחנו להפעיל את בדיקת האבטחה. ייתכן שתוסף בדפדפן או הרשת חוסמים אותה. נסו שוב';

/** A Hebrew sentence for whatever the API client threw. Never echoes server text. */
export const describeError = (error: unknown): string => {
  if (error instanceof NetworkError) return NETWORK_ERROR_MESSAGE;
  if (error instanceof BotCheckUnreachableError) return BOT_CHECK_UNREACHABLE_MESSAGE;
  if (error instanceof ApiError) return byCode[error.code] ?? GENERIC_ERROR_MESSAGE;
  return GENERIC_ERROR_MESSAGE;
};
