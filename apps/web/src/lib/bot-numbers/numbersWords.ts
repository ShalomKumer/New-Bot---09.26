import type { ExchangeNetwork } from '@app/shared';

/**
 * Every sentence of the numbers of a bot, in one place (docs/design/data-pages.md, rule 25: a card of money says how its number was made). The
 * words are the site's and never the server's. None of them claims what the site cannot back (H1): no percent, no "you deposited", no "failed"
 * for an order the site never learned the outcome of (ADR-9), and no promise that a number is live.
 */

export const NUMBERS_HEADING = 'המספרים של הבוט';
export const NUMBERS_LIST_LABEL = 'יתרה, תוצאה סגורה, עסקאות ופוזיציה פתוחה';

/** The network the numbers are of: testnet and real money are never added, so the page says which it is. */
export const NETWORK_WORDS: Record<ExchangeNetwork, string> = {
  testnet: 'רשת ניסיון, כסף לא אמיתי',
  mainnet: 'כסף אמיתי',
};

/** What the numbers are as of, and that the rounding is for display. Always shown: a page left open does not update itself. */
export const NUMBERS_AS_OF =
  'המספרים נטענו כשהדף נפתח, והם של הרשת שהבוט פועל בה עכשיו. הסכומים מעוגלים לתצוגה בלבד, והחישוב עצמו מדויק.';

/** The numbers are closed until the new documents are accepted (the API answers `LEGAL_CONSENT_REQUIRED`). */
export const NUMBERS_NEED_DOCUMENTS = 'המספרים של הבוט נפתחים אחרי אישור המסמכים המעודכנים.';
export const NUMBERS_NEED_DOCUMENTS_LINK = 'לאישור המסמכים';

// ---- The balance ----

export const BALANCE_LABEL = 'יתרה בתת־החשבון';
export const BALANCE_IS_FREE = 'הסכום החופשי, זה שאינו נעול בהוראה פתוחה.';
export const BALANCE_READ_AT = 'נקראה מהבורסה ב־';
export const BALANCE_LAST_TRY_FAILED =
  'הניסיון האחרון לקרוא אותה מחדש נכשל, ולכן ייתכן שהסכום ישן.';
export const BALANCE_NOT_READ_YET =
  'היתרה נקראת מהבורסה אחרי הוראה של הבוט, ופעם ביום כל עוד הבוט פועל.';
export const BALANCE_NOT_REFRESHED =
  'הבוט אינו פועל ולכן היתרה לא מתעדכנת, וייתכן שהיא ישנה מהעסקה האחרונה שלו.';
export const BALANCE_NOT_READ_WHILE_OFF = 'הבוט אינו פועל, ולכן היתרה שלו לא נקראת.';

// ---- The closed result ----

export const RESULT_LABEL = 'תוצאה סגורה';
export const RESULT_NOT_YET = 'התוצאה נקבעת כשהבוט סוגר מכירה שהבורסה אישרה.';
export const RESULT_LEAVES_OPEN_OUT =
  'פוזיציה פתוחה אינה כלולה בתוצאה, כי שוויה תלוי במחיר חי שהאתר אינו קורא.';

/** A coin the bot has orders in but has not closed a sell in, said beside the results of the others so its words are never without its coin. */
export const noClosedSellNote = (asset: string): string => `ב־${asset}: עוד אין מכירה סגורה.`;

/** How many sells a result is made of, with the coin when the bot has results in more than one. */
export const closedSellsNote = (sells: number, asset: string | null): string => {
  const sold = sells === 1 ? 'מכירה סגורה אחת' : `${sells} מכירות סגורות`;
  return `${asset === null ? '' : `ב־${asset}: `}${sold}, אחרי עמלות.`;
};

// ---- The trades ----

export const TRADES_LABEL = 'עסקאות';
export const TRADES_ONLY_CONFIRMED = 'נספרות כאן רק הוראות שהבורסה אישרה.';

export const buysAndSells = (buys: number, sells: number): string => {
  const bought = buys === 1 ? 'קנייה אחת' : `${buys} קניות`;
  const sold = sells === 1 ? 'מכירה אחת' : `${sells} מכירות`;
  return `${bought} · ${sold}`;
};
export const didNotTradeNote = (count: number): string =>
  count === 1
    ? 'הוראה אחת לא בוצעה (נדחתה, נכשלה או דולגה).'
    : `${count} הוראות לא בוצעו (נדחו, נכשלו או דולגו).`;
export const waitingNote = (count: number): string =>
  count === 1 ? 'הוראה אחת עדיין ממתינה.' : `${count} הוראות עדיין ממתינות.`;
export const unconfirmedCountNote = (count: number): string =>
  count === 1 ? 'הוראה אחת נשלחה לבורסה ולא אושרה.' : `${count} הוראות נשלחו לבורסה ולא אושרו.`;

// ---- The open position ----

export const POSITION_LABEL = 'פוזיציה פתוחה';
export const POSITION_NONE = 'אין';
export const POSITION_NONE_NOTE = 'הבוט אינו מחזיק מטבע שקנה ועוד לא מכר.';
export const POSITION_COST = 'עלות: ';
export const POSITION_COST_INCLUDES_FEES = 'העלות כוללת עמלות. שווי המטבע היום אינו מוצג.';

// ---- What stands beside the numbers ----

/**
 * An order that was sent and whose outcome the site never learned may have traded, so it is in no number and may have changed the result and the
 * open position (ADR-12, known limit 6; ADR-9). The words say "may be off" and never "failed".
 */
export const unconfirmedNotice = (count: number): string =>
  count === 1
    ? 'שלחנו לבורסה הוראה אחת ואין לנו אישור מה עלה בגורלה. ייתכן שהיא שינתה את התוצאה ואת הפוזיציה הפתוחה, ולכן המספרים האלה עלולים להיות לא מדויקים.'
    : `שלחנו לבורסה ${count} הוראות ואין לנו אישור מה עלה בגורלן. ייתכן שהן שינו את התוצאה ואת הפוזיציה הפתוחה, ולכן המספרים האלה עלולים להיות לא מדויקים.`;

/** Coin that a sell took beyond what the bot recorded buying: never "you deposited", because the site does not know where the coin came from (H1). */
export const BEYOND_RECORDED_BEFORE = 'נמכרו ';
export const BEYOND_RECORDED_AFTER = ' מעבר למה שהבוט רשם שקנה. הסכום הזה אינו חלק מהתוצאה.';

/** A commission that was paid in a coin that is neither of the pair is not converted: no source of rates exists. */
export const COMMISSION_LEFT_OUT_BEFORE = 'עמלות של ';
export const COMMISSION_LEFT_OUT_AFTER =
  ' שולמו במטבע שאינו אחד משני המטבעות של הזוג. לא המרנו אותן, ולכן הן אינן בתוצאה.';

export const ordersLeftOutNote = (count: number): string =>
  count === 1
    ? 'הוראה מאושרת אחת לא נכללה במספרים: היא נעשתה לפני שהמטבעות נרשמו, או שסכומה לא נקרא.'
    : `${count} הוראות מאושרות לא נכללו במספרים: הן נעשו לפני שהמטבעות נרשמו, או שסכומן לא נקרא.`;

// ---- The home: the totals of all the bots ----

export const HOME_NUMBERS_HEADING = 'המספרים של הבוטים';

/**
 * Every network is its own block and is never added to another (testnet is play money): the heading says which one and how many bots are on
 * it.
 */
export const networkHeading = (network: ExchangeNetwork, bots: number): string =>
  `${NETWORK_WORDS[network]} · ${bots === 1 ? 'בוט אחד' : `${bots} בוטים`}`;

/** The name of the list of cards of one network, for a screen reader. */
export const networkListLabel = (network: ExchangeNetwork): string =>
  `יתרה, תוצאה סגורה ועסקאות - ${NETWORK_WORDS[network]}`;

/** What the totals are as of, and that the networks are apart. Said once for the whole section: a page left open does not update itself. */
export const HOME_NUMBERS_AS_OF =
  'המספרים נטענו כשהדף נפתח, ומחולקים לפי הרשת שכל בוט פועל בה עכשיו: רשת ניסיון וכסף אמיתי לא נספרים יחד. הסכומים מעוגלים לתצוגה בלבד, והחישוב עצמו מדויק. הפירוט של כל בוט בדף שלו.';

export const BALANCES_LABEL = 'יתרה בתת־החשבונות';

/** None of the bots on the network was ever read: the words, never a zero. */
export const BALANCES_NONE_READ =
  'עוד לא נקראה יתרה של אף בוט ברשת הזאת. היא נקראת מהבורסה אחרי הוראה של בוט, ופעם ביום כל עוד הבוט פועל.';

/** How many bots a sum is made of, with the coin when the bots hold more than one. */
export const balanceSumNote = (bots: number, asset: string | null): string => {
  const made = bots === 1 ? 'היתרה של בוט אחד' : `סכום היתרות של ${bots} בוטים`;
  return `${asset === null ? '' : `ב־${asset}: `}${made}.`;
};

export const BALANCE_SUM_OLDEST_AT = 'הקריאה הישנה שבהן נעשתה ב־';

/** Some bots of the network were never read, so the sum is less than the whole. */
export const balancesPartialNote = (unread: number): string =>
  unread === 1
    ? 'יתרה של בוט אחד עוד לא נקראה, ולכן הסכום חלקי.'
    : `יתרה של ${unread} בוטים עוד לא נקראה, ולכן הסכום חלקי.`;
