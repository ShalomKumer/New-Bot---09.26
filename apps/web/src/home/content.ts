/** One step of "how it works". Plain text: no markup, no figure that could be taken for a result - `content.test.ts` pins it. */
export interface HomeStep {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

/** A thing a visitor should know before they sign up. */
export interface HomeFact {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

/**
 * Shown on the home page while the service is being built and the words are a draft. Removed (set to
 * null) when the engine trades with real money AND a lawyer approved these words - not before. The same
 * condition as the help page's notice.
 */
export const HOME_NOTICE: string | null =
  'האתר עדיין בבנייה: המסחר האוטומטי עוד לא פועל בכסף אמיתי, והנוסח כאן טיוטה לבדיקת עורך דין. הוא אינו ייעוץ משפטי או פיננסי.';

/** The one sentence under the name. Says what is MEANT to happen; the notice above it says it does not trade yet. */
export const HOME_LEAD =
  'אסטרטגיית מסחר שולחת איתות, והוא אמור להתבצע אוטומטית בתת-החשבון שלכם בבורסה, שם נשאר הכסף.';

/**
 * How it works, in the order a person goes through it. Every step says what the site does TODAY; when the
 * product changes, the step changes in the same change (like `help/content.ts`).
 */
export const HOME_STEPS: readonly HomeStep[] = [
  {
    id: 'strategy',
    title: 'בוחרים אסטרטגיה',
    text: 'נרשמים, מאמתים את הכתובת ובוחרים אסטרטגיה מהרשימה.',
  },
  {
    id: 'account',
    title: 'מחברים תת-חשבון בבורסה',
    text: 'מדריך צעד אחר צעד עוזר ליצור תת-חשבון ומפתח API. האתר בודק את המפתח מול הבורסה לפני ששומר אותו, ולפני ההתחלה מסמנים שקראתם את גילוי הסיכונים.',
  },
  {
    id: 'signals',
    title: 'האיתותים מגיעים לתת-החשבון שלכם',
    text: 'כל איתות של האסטרטגיה אמור להתבצע בתת-החשבון של הבוט שלכם, ורק בו. את הבוט אפשר להשהות או למחוק בעמוד הבוטים.',
  },
];

/** What a person should know before they sign up. The risk itself is the risk disclosure's own summary, shown beside these. */
export const HOME_FACTS: readonly HomeFact[] = [
  {
    id: 'money',
    title: 'הכסף נשאר בחשבון שלכם',
    text: 'האתר אינו מחזיק את הכסף. הוא שומר רק מפתח API מוצפן שמאפשר מסחר, ומפתח שמאפשר משיכה נדחה ולא נשמר.',
  },
  {
    id: 'stop',
    title: 'אפשר לעצור גם כשהאתר לא זמין',
    text: 'מוחקים או משביתים את מפתח ה-API בחשבון שלכם בבורסה. סגירה של פוזיציות פתוחות נעשית בבורסה בלבד.',
  },
  {
    id: 'advice',
    title: 'אין כאן ייעוץ',
    text: 'האתר אינו נותן ייעוץ השקעות ואינו בודק אם אסטרטגיה מתאימה לכם. ההחלטה להפעיל בוט היא שלכם בלבד.',
  },
  {
    id: 'result',
    title: 'אין התחייבות לתוצאה',
    text: 'מסחר במטבעות קריפטוגרפיים כרוך בסיכון להפסד, עד אובדן כל הסכום שבחשבון. תוצאות בעבר אינן מעידות על העתיד.',
  },
];

/** The headings of the sections, in the order they are shown to a visitor. */
export const HOME_HEADINGS = {
  risk: 'הסיכון',
  how: 'איך זה עובד',
  facts: 'מה חשוב לדעת',
  help: 'שאלות או בעיה?',
} as const;

/** The link under the risk disclosure's own summary, to the whole document. */
export const HOME_RISK_LINK = 'לגילוי הסיכונים המלא';

/** For the people who cannot get in, or did not find what they wanted. The links are named differently from the footer's. */
export const HOME_HELP_TEXT =
  'לא מצליחים להיכנס, או שיש שאלה? בעמוד השאלות והתשובות יש הסברים, ואם לא מצאתם אפשר לכתוב לנו.';
export const HOME_HELP_LINKS = {
  help: 'לשאלות ותשובות',
  contact: 'לכתוב לנו',
} as const;

/** Shown to a signed-in person whose documents changed: they are asked to accept before anything else. */
export const HOME_PENDING_NOTICE =
  'יש נוסח מעודכן של המסמכים שדורש את אישורכם. עד האישור אפשר רק לראות בוט, לשנות את שמו, להשהות אותו או למחוק אותו.';
export const HOME_PENDING_LINK = 'לאישור המסמכים';
