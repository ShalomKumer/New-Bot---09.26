// The words of the strategies pages, as data: one place to read them (docs/design/trading.md). The words of a bot that two pages say
// (the bots page and the control panel) are in `lib/bots/botWords.ts`.

export const STRATEGIES_TITLE = 'אסטרטגיות';
export const STRATEGIES_ADMIN_NOTE =
  'כמנהלים אתם רואים את כל האסטרטגיות, כולל טיוטות ואסטרטגיות לא פעילות.';
export const NEW_STRATEGY = 'אסטרטגיה חדשה';
export const STRATEGIES_NONE = 'אין עדיין אסטרטגיות זמינות.';
export const STRATEGIES_NONE_ADMIN = 'עדיין לא נוצרו אסטרטגיות.';

export const START_TRADING = 'להתחיל לסחור';
/** A person runs a strategy once: the page of the strategy and the start path say it in the same words. */
export const ALREADY_RUNNING = 'כבר יש לך בוט על האסטרטגיה הזו.';
export const ALREADY_RUNNING_LINK = 'לדף הבוט';
/** The name of a row's button for a screen reader: the visible words are inside it, and the strategy is named. */
export const startLabel = (name: string): string => `${START_TRADING} באסטרטגיה ${name}`;

/** The strategy's facts, as the list of chips is called for a screen reader. */
export const STRATEGY_FACTS_LABEL = 'פרטי האסטרטגיה';

/** For an operator whose account has no two-factor: why the tools are missing, and the way to them. */
export const TWO_FACTOR_NOTE = 'כדי לנהל אסטרטגיות ומדריכים יש להפעיל אימות דו-שלבי בחשבון.';
export const TWO_FACTOR_LINK = 'להפעלה בעמוד החשבון';

/** The first two sentences of the risk disclosure's summary (`legal/risk.ts`, pinned by a test), said above the strategies. */
export const RISK_SENTENCE =
  'מסחר בנכסים דיגיטליים מסוכן. אתם עלולים להפסיד את כל הכסף שבחשבון המסחר.';
/** The sentence about what the bot trades with, said on the page of one strategy only (it is also in the confirmation of starting). */
export const ALL_IN_SENTENCE =
  'הבוט סוחר ב-100% מהיתרה שבתת-החשבון, ולכן מעבירים לתת-החשבון רק את הסכום שמוכנים לסחור בו.';
export const RISK_LINK = 'גילוי סיכונים';

export const WHAT_HAPPENS_TITLE = 'מה קורה כשלוחצים';
export const WHAT_HAPPENS_STEPS: readonly string[] = [
  'בוחרים בורסה, ומדריך מוביל ליצירת תת-חשבון ולמפתח API.',
  'מזינים את המפתח. המפתח חייב להיות עם הרשאת מסחר בלבד: מפתח שמאפשר משיכת כספים יידחה.',
  'מאשרים את גילוי הסיכונים, והבוט מתחיל.',
];
