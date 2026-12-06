/**
 * The words of the operator's window on a person's numbers (docs/admin.md): the same numbers the person sees, shown only when the operator
 * presses, and recorded in the security log every time. The words of the cards themselves are the person's (`numbersWords.ts`): money says
 * the same things to the operator.
 */

export const OPERATOR_NUMBERS_TITLE = 'מספרי הבוטים';

/** What the operator is told before pressing: it is the person's view, it is loaded only now, and the look is recorded. */
export const OPERATOR_NUMBERS_NOTE =
  'אלה המספרים שהמשתמש רואה אצלו. הם נטענים רק בלחיצה על הכפתור, וכל הצגה נרשמת ביומן האבטחה.';

export const OPERATOR_NUMBERS_SHOW = 'הצגת המספרים של הבוטים';
export const OPERATOR_NUMBERS_RELOAD = 'טעינה מחדש של המספרים';

/** The name of the region the answer arrives in, for a screen reader. */
export const OPERATOR_NUMBERS_REGION = 'המספרים של הבוטים של המשתמש';

/** Said to a screen reader when the numbers arrive under the button the operator is still on. */
export const OPERATOR_NUMBERS_LOADED = 'המספרים נטענו.';

export const OPERATOR_NUMBERS_NO_BOTS = 'אין למשתמש בוטים, ולכן אין מספרים להציג.';

/** Before the totals of a person with more than one bot: what they are. */
export const OPERATOR_TOTALS_NOTE = 'סיכום כל הבוטים של המשתמש, לפי רשת:';

/** What the numbers are as of: the press, not a live value. */
export const OPERATOR_NUMBERS_AS_OF =
  'המספרים נטענו ברגע הלחיצה והם נכונים לאותו רגע. הסכומים מעוגלים לתצוגה בלבד, והחישוב עצמו מדויק. רשת ניסיון וכסף אמיתי לא נספרים יחד.';

/** A bot the numbers name that is not among the bots listed above (the list shows only the newest). */
export const OPERATOR_BOT_NOT_LISTED = 'בוט שאינו ברשימה שלמעלה';

/** The name of the list of cards of one bot. */
export const operatorBotListLabel = (name: string): string =>
  `יתרה, תוצאה סגורה, עסקאות ופוזיציה פתוחה - ${name}`;
