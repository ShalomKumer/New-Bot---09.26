// The words of the signed-in home, the control panel (docs/design/home.md, "The control panel"). What the site already said keeps its
// place: the notice and the pending-documents note are in `content.ts`, the notes about a bot in `lib/bots/botWords.ts`. What was
// written by that design (a proposal the user approved with the layout) is marked. No figure of money, no result, no promise
// (H1): a count of the person's own bots is allowed, a gain or a loss is not.

/** The greeting, the page's title (the tab keeps saying the site's name, so a name never stays in the history of a shared device, S9). */
export const greeting = (displayName: string): string => `שלום, ${displayName}`;

/** The heading of the section of the bots. It is on the page in every state - loading, failed, empty and full - so that a retry can put focus on it. */
export const PANEL_BOTS_HEADING = 'הבוטים שלי';

/** The line under the greeting: "2 of 3 bots are running" (written by this design). The numbers are set apart where they are shown. */
export const PANEL_SUMMARY = { of: 'מתוך', rest: 'הבוטים פעילים' } as const;

/** The label of the row of statistics, for a screen reader (the site's words from the sketch). */

/** The four counts (written by this design). */
export const PANEL_STAT_LABELS = {
  total: 'בוטים',
  running: 'פעילים',
  idle: 'לא פעילים',
  attention: 'דורשים טיפול',
} as const;

/** What a person with no bots yet is told, and the one button of that state. The "ready" line is not said while documents wait: the strategies are closed until they are accepted. */
export const PANEL_EMPTY = {
  none: 'עדיין אין לך בוטים.',
  ready: 'החשבון מוכן. בחרו אסטרטגיה וחברו תת-חשבון בבורסה כדי להתחיל.',
  toStrategies: 'לאסטרטגיות',
} as const;

/** The link of a row and of a note to the bots page. Its accessible name says which bot: a control repeated on every row names its row (rule 7 of docs/design/home.md). */
export const PANEL_MANAGE = 'ניהול';
export const manageLabel = (botName: string): string => `${PANEL_MANAGE} הבוט ${botName}`;

/** The link of a row to the page of that bot (docs/design/data-pages.md): the details, which hold the mode and the proposal. Turning off and deleting stay on the bots page. */
export const PANEL_DETAILS = 'פרטים';
export const detailsLabel = (botName: string): string => `${PANEL_DETAILS} על הבוט ${botName}`;

/** The note for proposals that wait: what they are, that nothing is sent until the person decides, and that they have no time limit (ADR-11). */
export const waitingNote = (count: number): string =>
  count === 1
    ? 'הצעה אחת ממתינה לאישורכם. לא נשלחת לבורסה פקודה בלי אישור, וההצעה ממתינה לכם בלי מגבלת זמן.'
    : `${String(count)} הצעות ממתינות לאישורכם. לא נשלחת לבורסה פקודה בלי אישור, וכל הצעה ממתינה לכם בלי מגבלת זמן.`;

/** The note for orders that wait for their owner (the exchange did not answer, or refused the bot's key; the card says which): nothing is sent until they decide, and they do not expire. */
export const heldNote = (count: number): string =>
  count === 1
    ? 'פקודה אחת מחכה להחלטה שלכם, כי לא בוצעה. בלי החלטה לא יישלח דבר.'
    : `${String(count)} פקודות מחכות להחלטה שלכם, כי לא בוצעו. בלי החלטה לא יישלח דבר.`;

/** The text of the link from a note to the bots page. It is its own words, not the section's heading: renaming the one must not rename the other. */
export const PANEL_TO_BOTS = 'הבוטים שלי';

/**
 * The one note for several bots whose strategy was switched off (the user approved the wording on 2026-11-22): "5 בוטים הופסקו, כי ...:
 * A, B, C ועוד 2 בוטים." The count and the names are set apart where they are shown, and the one bot that is left over has its own words.
 */
export const GROUPED_OFF = {
  stopped: 'בוטים הופסקו',
  because: ', כי האסטרטגיה שלהם הושבתה על ידי מנהל ואינה שולחת יותר אותות קנייה ומכירה: ',
  comma: ', ',
  and: ' ו-',
  andMore: (more: number): string => (more === 1 ? ' ועוד בוט אחד' : ` ועוד ${more} בוטים`),
  end: '.',
} as const;

// The money of the signed-in home (2026-12-10, `feature/web-home-dashboard`, the owner chose version 1 of the design canvas: cards of the sums, the
// balance by bot, the state of the bots, and a table). Real money only. What the site already said about a figure keeps its place in
// `lib/bot-numbers/numbersWords.ts`; what is written here is a proposal the owner approved with the design.

/** The heading of the money of the bots (the page's second, after the greeting). */
export const HOME_MONEY_HEADING = 'הכסף בבוטים';

export const HOME_MONEY_LIST_LABEL = 'יתרה, פוזיציות פתוחות, תוצאה סגורה ועסקאות';

/** The first card: with one bot it is that bot's balance by its name, with more it is the balance in all of them. */
export const balanceCardLabel = (bots: number, name: string | null): string =>
  bots === 1 && name !== null ? `יתרה בבוט "${name}"` : `יתרה ב־${String(bots)} בוטים`;

/** The cost of what the bots hold and have not sold, summed per coin; the value of the coin today is never shown. */
export const POSITIONS_SUM_LABEL = 'בפוזיציות פתוחות';
export const POSITIONS_SUM_NONE = 'אין';
export const POSITIONS_SUM_NONE_NOTE = 'אף בוט לא מחזיק מטבע שקנה ועוד לא מכר.';
export const positionsSumNote = (positions: number): string =>
  positions === 1 ? 'פוזיציה אחת.' : `${String(positions)} פוזיציות.`;

export const BY_BOT_HEADING = 'היתרה לפי בוט';
/** Said where there is no ring yet: the balance was not read, or it is in more than one coin, or it is nothing. */
export const BY_BOT_NOT_YET =
  'כאן תופיע החלוקה של היתרה בין הבוטים, אחרי שהיתרה נקראת מהבורסה ורק כשהיא באותו מטבע בכל הבוטים.';
/** Said under a ring of one bot (the owner, 2026-12-11: data from one bot too). */
export const BY_BOT_ONLY_ONE = 'כל היתרה כרגע בבוט אחד. כשיתווסף בוט, הטבעת תתחלק ביניהם.';
/** Said in the empty card of a person with no bots yet. */
export const BY_BOT_EMPTY = 'כאן יופיע כמה כסף יש בכל בוט, כבר מהבוט הראשון.';
/** What a screen reader says of the ring: the shares, in words and percentages - the figures themselves are never in it. */
export const byBotRingLabel = (parts: readonly string[]): string =>
  `היתרה לפי בוט: ${parts.join(', ')}`;
export const percentWords = (permille: number): string =>
  `${(permille / 10).toLocaleString('he-IL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export const STATUS_HEADING = 'מצב הבוטים';

/** The table of the bots, and the words of its columns. */
export const BOTS_TABLE_CAPTION =
  'הבוטים שלי בכסף אמיתי: מצב, יתרה, פוזיציה פתוחה, תוצאה סגורה ועסקאות';
export const TABLE_HEADS = {
  bot: 'בוט',
  state: 'מצב',
  balance: 'יתרה פנויה',
  position: 'פוזיציה פתוחה, עלות',
  result: 'תוצאה סגורה',
  trades: 'עסקאות',
} as const;

/** What a figure of a bot's row says while it is not there. */
export const CELL_WORDS = {
  loading: 'נטען…',
  failed: 'לא נטען',
  none: '—',
  balanceMaybeOld: 'ייתכן שהסכום ישן',
} as const;

/** What the money of the home is as of: said once for the whole section, because a page left open does not update itself. */
export const HOME_MONEY_AS_OF =
  'המספרים נטענו כשהדף נפתח. הסכומים מעוגלים לתצוגה בלבד, והחישוב עצמו מדויק. הפירוט של כל בוט בדף שלו.';

// The home of a person with no bots yet (2026-12-11, `feature/web-home-empty-state`: version 2 of the design canvas, chosen by the owner). It looks
// like the home with bots, empty: the first step is a button by the greeting, the money is four empty figures, and the table of the bots is its
// frame with a note. Written by this design; no figure and no promise (H1).

/** The button to the strategies: the orange one by the greeting, and the outlined one inside the empty table. */
export const HOME_START = 'התחברות לאסטרטגיה';

/** The line under the greeting of a person with no bots. */
export const HOME_EMPTY_LINE = `${PANEL_EMPTY.none} הבוט הראשון מתחיל מאסטרטגיה.`;

/** The four figures of the money, empty: what each will be. A screen reader hears `EMPTY_FIGURE_NONE` where a dash is drawn. */
export const EMPTY_FIGURE_LABELS = [
  'יתרה בבוטים',
  POSITIONS_SUM_LABEL,
  TABLE_HEADS.result,
  TABLE_HEADS.trades,
] as const;
export const EMPTY_FIGURE_NONE = 'אין עדיין';
export const EMPTY_FIGURES_NOTE = 'המספרים יופיעו כאן אחרי שתחברו את הבוט הראשון.';

/** What the table of the bots says while there is no bot to list. */
export const EMPTY_TABLE_NOTE =
  'כאן תופיע רשימת הבוטים שלך: היתרה, הפוזיציה, התוצאה, העסקאות והמצב של כל אחד.';
