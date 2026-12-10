import { SERVICE_NOTICE } from '../notice.js';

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

/** The draft notice above the home page: the same text, and the same switch, as the help page's (`src/notice.ts`). */
export const HOME_NOTICE: string | null = SERVICE_NOTICE;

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
    text: 'מסחר בנכסים דיגיטליים כרוך בסיכון להפסד, ובחשבון שמאפשר מינוף ההפסד עלול לעלות על הסכום שהפקדתם. תוצאות בעבר אינן מעידות על העתיד.',
  },
];

/** The headings of the sections, in the order they are shown to a visitor. */
export const HOME_HEADINGS = {
  how: 'איך זה עובד',
  facts: 'מה חשוב לדעת',
  faq: 'שאלות ותשובות',
  help: 'שאלות או בעיה?',
} as const;

/**
 * The `id` of each section's heading, where the bar's links land (docs/design/home.md, "The opening of 2026-12-10"). One place, so the
 * bar, the sections and their tests cannot drift apart.
 */
export const HOME_SECTION_IDS = {
  how: 'home-how',
  facts: 'home-facts',
  faq: 'home-faq',
  help: 'home-help',
} as const;

/** The sections the bar jumps to, in the order of the page: its links are named like the headings they land on. */
export const HOME_BAR_SECTIONS = ['how', 'facts', 'faq'] as const;

/** The words of the visitor's bar besides the section links (the owner's proposal, 2026-12-10). */
export const HOME_BAR_WORDS = {
  /** The name of the group of section links, for a screen reader. */
  sections: 'חלקי הדף',
  menu: 'תפריט',
  signIn: 'התחברות',
  register: 'הרשמה',
} as const;

/** For the people who cannot get in, or did not find what they wanted. The links are named differently from the footer's. */
export const HOME_HELP_TEXT =
  'לא מצליחים להיכנס, או שיש שאלה? בעמוד השאלות והתשובות יש הסברים, ואם לא מצאתם אפשר לכתוב לנו.';
export const HOME_HELP_LINKS = {
  help: 'לשאלות ותשובות',
  contact: 'לכתוב לנו',
} as const;

/** Shown to a signed-in person with documents to accept (never accepted, or the text changed). The routes left open are the gate's own: a bot to see, rename, pause or delete, and the account pages. */
export const HOME_PENDING_NOTICE =
  'יש מסמכים שעוד לא אישרתם, או שנוסחם התעדכן. עד האישור אפשר לראות בוט, לשנות את שמו, להשהות אותו או למחוק אותו, ולנהל את החשבון.';
export const HOME_PENDING_LINK = 'לאישור המסמכים';
