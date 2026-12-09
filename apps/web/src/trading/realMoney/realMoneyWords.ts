import type { ExchangeNetwork } from '@app/shared';
import { NETWORK_WORDS } from '../../lib/bot-numbers/numbersWords.js';

// The words about WHICH money a bot trades with, said by the start path, the key forms and the lists. One place, so that the pages cannot
// tell a person different things about the same choice. A decision about money (rule 28 of docs/design/data-pages.md): nothing is
// preselected, and each choice says what it does and what it costs. The sentences of consequence are for the lawyer.

// The name of each market is the one the numbers already use (`NETWORK_WORDS`): the site calls one thing by one name.

/** The group on the screen of the mode: the question, why it has no default and what it cannot be turned into later. */
export const NETWORK_STEP_LEGEND = 'באיזה כסף הבוט יסחר?';
export const NETWORK_STEP_LEAD =
  'זו החלטה על כסף ולכן אין לה ברירת מחדל. בוט סוחר בסוג אחד של כסף: כדי לעבור לסוג אחר צריך למחוק את הבוט ולהתחיל מחדש.';
/**
 * The sentence above the cards of the mode when the money is asked above them: the old one ("it can be changed at any time") would read as
 * being about the money, which cannot be changed, so it is told apart here.
 */
export const MODE_STEP_LEAD_AFTER_MONEY =
  'את אופן המסחר בוחרים גם כן בלי ברירת מחדל, ובניגוד לסוג הכסף אפשר לשנות אותו בכל עת מעמוד הבוט.';
export const NETWORK_STEP_ERROR = 'יש לבחור באיזה כסף הבוט יסחר כדי להמשיך';

export interface NetworkOption {
  readonly network: ExchangeNetwork;
  readonly title: string;
  /** What it does. */
  readonly does: string;
  /** What it costs. */
  readonly costs: string;
}

/** The two cards of the group, in this order: the trial network first, because it is the one that risks nothing. */
export const NETWORK_OPTIONS: readonly NetworkOption[] = [
  {
    network: 'testnet',
    title: NETWORK_WORDS.testnet,
    does: 'הבוט סוחר ברשת הניסיון של הבורסה: כסף שאינו אמיתי, בלי סיכון לכסף שלכם.',
    costs:
      'המפתח נוצר באתר הניסיון של הבורסה ולא בחשבון הרגיל שלכם, ותוצאות הניסיון אינן מראות מה היה קורה בכסף אמיתי.',
  },
  {
    network: 'mainnet',
    title: NETWORK_WORDS.mainnet,
    does: 'הבוט סוחר בתת-חשבון אמיתי שלכם בבורסה, בכסף שלכם.',
    costs:
      'אפשר להפסיד כסף. החיבור דורש אימות דו-שלבי פעיל בחשבון, ובכל חיבור של מפתח גם את הסיסמה ואת הקוד.',
  },
];

/** The key's screen when the money is real: what the key must be, and why the password and the code are asked. */
export const REAL_MONEY_KEY_LEAD = 'זה חיבור בכסף אמיתי. כמה דברים לפני שממשיכים:';
export const REAL_MONEY_KEY_POINTS: readonly string[] = [
  'השתמשו בתת-חשבון ייעודי לבוט הזה, ושימו בו רק סכום שאתם מוכנים שהבוט יסחר בו. הבוט עשוי לסחור בכל היתרה שבו.',
  'המפתח חייב להיות עם הרשאת מסחר בשוק הספוט בלבד, ומוגבל אצל הבורסה לכתובת ה-IP של האתר. מפתח שמאפשר משיכה, או הרשאה נוספת כלשהי, יידחה.',
  'תת-חשבון אחד מחובר לאתר פעם אחת בלבד.',
];

/** The two fields that prove the person is at the keyboard. */
export const PROOF_LEGEND = 'אישור זהות לחיבור בכסף אמיתי';
export const PROOF_LEAD =
  'הסיסמה והקוד נשלחים פעם אחת, יחד עם המפתח, ואינם נשמרים. קוד שהשתמשתם בו כבר לא יתקבל שוב.';
export const PROOF_PASSWORD_LABEL = 'סיסמה נוכחית';

/** A person whose account has no two-factor cannot connect or run a real bot: the way to turn it on is next to the sentence. */
export const REAL_MONEY_TWO_FACTOR_OFF =
  'כדי לסחור בכסף אמיתי צריך להפעיל אימות דו-שלבי בחשבון. בלי אימות דו-שלבי אי אפשר לחבר מפתח אמיתי, והבוט לא ישלח פקודות לבורסה.';
export const REAL_MONEY_TWO_FACTOR_LINK = 'להפעלת אימות דו-שלבי';

/** The sign on a bot of the real exchange, in a row and on the bot's page. Money and risk: no character, no sticker. */
export const REAL_MONEY_SIGN = NETWORK_WORDS.mainnet;
