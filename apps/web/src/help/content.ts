import { accountPath } from '../account/tabs.js';
import { SERVICE_NOTICE } from '../notice.js';

/** A link under an answer: a page of this site that the answer talks about. */
export interface HelpLink {
  readonly to: string;
  readonly label: string;
}

export interface HelpItem {
  readonly id: string;
  readonly question: string;
  /** Plain paragraphs. No markup, no figures that could be taken for a promise - `content.test.ts` pins both. */
  readonly answer: readonly string[];
  readonly links?: readonly HelpLink[];
}

export interface HelpGroup {
  readonly id: string;
  readonly heading: string;
  readonly items: readonly HelpItem[];
}

/** The draft notice above the help page: the same text, and the same switch, as the home page's (`src/notice.ts`). */
export const HELP_NOTICE: string | null = SERVICE_NOTICE;

/**
 * The answer people need when everything goes wrong: how to stop all trading at once, even if this site is down. It is not in a group: the
 * help page shows it first, in the serious zone's note, above the index (docs/design/help-contact.md, rule 4), and the index counts only
 * the questions of the groups. Its words are the ones it always had.
 */
export const HELP_STOP: HelpItem = {
  id: 'stop-now',
  question: 'איך עוצרים הכול מיד, גם אם האתר לא זמין?',
  answer: [
    'היכנסו לחשבון שלכם בבורסה ומחקו או השביתו את מפתח ה-API של תת-החשבון. בלי המפתח אי אפשר לפעול בחשבון, וזה לא תלוי באתר שלנו.',
    'סגירה של פוזיציות פתוחות נעשית בבורסה בלבד.',
  ],
};

/** The answer that wears the serious zone's mark wherever it is shown: it is about risk and about the money (rule 5 of docs/design/help-contact.md). */
export const HELP_SERIOUS_IDS: ReadonlySet<string> = new Set(['result']);

/**
 * The questions and answers of the help page, as data, in the order they are shown. Every answer says
 * what the site does TODAY; when the product changes, the answer changes in the same change. The words
 * are a draft for a lawyer, like the three legal texts: no advice, and no promise of a result.
 */
export const HELP_GROUPS: readonly HelpGroup[] = [
  {
    id: 'how',
    heading: 'איך זה עובד',
    items: [
      {
        id: 'what',
        question: 'מה האתר עושה?',
        answer: [
          'אסטרטגיית מסחר שולחת איתותים: קנייה או מכירה של נכס. מי שחיבר לאסטרטגיה בוט משלו אמור לקבל כל איתות בתת-החשבון שלו בבורסה, ורק שם.',
          'כל בוט פועל על תת-חשבון נפרד בבורסה, שאתם פותחים ומפקידים בו את הסכום שתבחרו.',
        ],
        links: [{ to: '/strategies', label: 'לאסטרטגיות' }],
      },
      {
        id: 'money',
        question: 'האם האתר מחזיק את הכסף שלי?',
        answer: [
          'לא. הכסף נשאר בחשבון שלכם בבורסה. האתר שומר רק מפתח API מוצפן, שמאפשר מסחר.',
          'מפתח שמאפשר משיכת כספים נדחה ולא נשמר.',
        ],
      },
      {
        id: 'result',
        question: 'האם אפשר להרוויח?',
        answer: [
          'אין לנו כל התחייבות לתוצאה. מסחר בנכסים דיגיטליים כרוך בסיכון להפסד, ובחשבון שמאפשר מינוף ההפסד עלול לעלות על הסכום שהפקדתם.',
          'תוצאות של אסטרטגיה בעבר אינן מעידות על העתיד. מומלץ לקרוא את גילוי הסיכונים לפני שמתחילים.',
        ],
        links: [{ to: '/legal/risk', label: 'גילוי סיכונים' }],
      },
      {
        id: 'advice',
        question: 'האם זה ייעוץ השקעות?',
        answer: [
          'לא. האתר אינו נותן ייעוץ השקעות, אינו מתאים אסטרטגיה לאדם מסוים ואינו בודק אם היא מתאימה לכם.',
          'ההחלטה להפעיל בוט, באיזו אסטרטגיה ועל איזה סכום, היא שלכם בלבד.',
        ],
        links: [{ to: '/legal/terms', label: 'תנאי שימוש' }],
      },
    ],
  },
  {
    id: 'bots',
    heading: 'בוטים ומפתחות',
    items: [
      {
        id: 'connect',
        question: 'איך מחברים בוט?',
        answer: [
          'נכנסים לעמוד האסטרטגיה ובוחרים התחלת מסחר. שם יש מדריך צעד אחר צעד ליצירת תת-חשבון ומפתח API בבורסה.',
          'מזינים את המפתח ומסמנים שקראתם את גילוי הסיכונים. האתר בודק את המפתח מול הבורסה לפני ששומר אותו.',
        ],
        links: [{ to: '/strategies', label: 'לאסטרטגיות' }],
      },
      {
        id: 'permission',
        question: 'איזו הרשאה נותנים למפתח?',
        answer: ['הרשאת מסחר בלבד. לעולם אל תפעילו הרשאת משיכה: מפתח כזה נדחה ולא נשמר.'],
      },
      {
        id: 'stop',
        question: 'איך עוצרים בוט?',
        answer: [
          'בעמוד הבוטים שלי אפשר להשהות בוט, לשנות את שמו או למחוק אותו. הפעולות האלה פתוחות גם לחשבון שעוד לא אישר נוסח מעודכן של המסמכים.',
          'מחיקת בוט מוחקת מהאתר את המפתח שלו. היא אינה סוגרת פוזיציות פתוחות ואינה מבטלת פקודות שכבר נשלחו לבורסה. את זה עושים בבורסה.',
        ],
        links: [{ to: '/bots', label: 'הבוטים שלי' }],
      },
    ],
  },
  {
    id: 'account',
    heading: 'החשבון וההתחברות',
    items: [
      {
        id: 'verify-mail',
        question: 'לא הגיע מייל לאימות הכתובת',
        answer: [
          'בדקו בתיקיית הספאם. בעמוד אימות הכתובת אפשר לבקש קישור חדש, דקה אחרי הקודם.',
          'אם הקלדתם כתובת שגויה, אפשר לתקן אותה באותו עמוד, עם הסיסמה. הקישור תקף ל-24 שעות ועובד פעם אחת.',
        ],
      },
      {
        id: 'forgot',
        question: 'שכחתי סיסמה',
        answer: [
          'בעמוד ההתחברות בוחרים ‘שכחתי סיסמה’. נשלח קישור שתקף לשעה אחת ועובד פעם אחת. איפוס הסיסמה מנתק את כל המכשירים המחוברים.',
        ],
        links: [{ to: '/forgot-password', label: 'איפוס סיסמה' }],
      },
      {
        id: 'two-factor-lost',
        question: 'איבדתי את הטלפון עם האימות הדו-שלבי',
        answer: [
          'כשהפעלתם את האימות קיבלתם 10 קודי גיבוי, וכל אחד מהם טוב פעם אחת. אפשר להיכנס עם אחד מהם במקום הקוד מהאפליקציה.',
          'אם אין לכם קוד גיבוי, כתבו לנו מעמוד יצירת הקשר. לפני שנשנה משהו בחשבון נוודא שאתם הבעלים שלו.',
        ],
        links: [{ to: '/contact', label: 'יצירת קשר' }],
      },
      {
        id: 'locked',
        question: 'החשבון ננעל אחרי ניסיונות כושלים',
        answer: [
          'אחרי כמה ניסיונות כניסה כושלים החשבון ננעל לכמה דקות. המתינו ונסו שוב. אם לא אתם ניסיתם להיכנס, החליפו סיסמה אחרי שתצליחו.',
        ],
      },
      {
        id: 'manage',
        question: 'איך משנים כתובת, סיסמה או שם, ואיך מנתקים מכשירים?',
        answer: [
          'הכול בעמוד החשבון. החלפת כתובת נעשית בקישור שנשלח לכתובת החדשה. לכתובת הישנה נשלח קישור שמאפשר לבטל, אם זה לא אתם.',
        ],
        links: [{ to: '/account', label: 'החשבון שלי' }],
      },
      {
        id: 'delete',
        question: 'איך מוחקים חשבון?',
        answer: [
          'בעמוד החשבון מבקשים מחיקה: נשלח קישור במייל, ואחריו עמוד אישור. המחיקה מוחקת את הבוטים ואת המפתחות שלהם ואת פרטי החשבון.',
          'אנחנו שומרים את אישורי המסמכים ואת יומן האבטחה, כמפורט במדיניות הפרטיות. האתר אינו סוגר פוזיציות פתוחות ואינו מבטל מפתחות בבורסה.',
        ],
        links: [{ to: '/legal/privacy', label: 'מדיניות פרטיות' }],
      },
    ],
  },
  {
    id: 'privacy',
    heading: 'פרטיות',
    items: [
      {
        id: 'data',
        question: 'איזה מידע נשמר עליי, ואיך מקבלים עותק?',
        answer: [
          'מדיניות הפרטיות מפרטת מה נשמר ולמה. בעמוד החשבון אפשר לבקש עותק של המידע האישי: נשלח קישור לכתובת שלכם, והקובץ נוצר רק כשאתם לוחצים עליו.',
        ],
        links: [
          { to: '/legal/privacy', label: 'מדיניות פרטיות' },
          { to: accountPath('data'), label: 'החשבון שלי' },
        ],
      },
    ],
  },
];

/** Every question and answer of the page, the stop answer first: what its text and its tests are made of. */
export const HELP_ITEMS: readonly HelpItem[] = [
  HELP_STOP,
  ...HELP_GROUPS.flatMap((group) => group.items),
];
