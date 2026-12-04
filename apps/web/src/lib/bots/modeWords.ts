import type { ConnectionMode } from '@app/shared';

// The words about HOW a bot trades, said by the start path, the bot's page, the lists and the dialog that changes it. One place, so that
// the pages cannot tell a person different things about the same choice. A decision about money (rule 28 of docs/design/data-pages.md):
// nothing is preselected, and each choice says what it does and what it costs. The two sentences of consequence are for the lawyer.

/** What a mode is called, in a row, a flag and a button. */
export const MODE_WORDS: Readonly<Record<ConnectionMode, string>> = {
  auto: 'מסחר אוטומטי',
  manual: 'מסחר ידני',
};

/** A bot made before the choice existed has no mode: it is said honestly, and it trades nothing until one is chosen. */
export const MODE_NOT_CHOSEN = 'מצב המסחר לא נבחר';

/** The words of a bot's mode, for a flag or a line. */
export const modeWordsOf = (mode: ConnectionMode | undefined): string =>
  mode === undefined ? MODE_NOT_CHOSEN : MODE_WORDS[mode];

/** The step in the line of dots of the start path, and the heading of its screen. */
export const MODE_STEP_NAME = 'מצב המסחר';
export const MODE_STEP_LEGEND = 'איך הבוט יסחר?';
export const MODE_STEP_LEAD =
  'זו החלטה על כסף, ולכן אין ברירת מחדל. אפשר לשנות אותה בכל עת מעמוד הבוט.';
export const MODE_STEP_ERROR = 'יש לבחור מצב מסחר כדי להמשיך';
export const MODE_STEP_NEXT = 'הבא';
/** Said on the step, because a proposal that waits is not sent by mail (a real mail provider comes in stage 7). */
export const MODE_STEP_NO_MAIL =
  'אין מייל על הצעה שממתינה: היא מופיעה באתר בלבד, ולכן במסחר ידני צריך להיכנס אליו.';
/** Added to the name of a dot that cannot be used until the mode is chosen. */
export const MODE_LOCKED_REASON = 'צריך לבחור קודם מצב מסחר';

export interface ModeOption {
  readonly mode: ConnectionMode;
  readonly title: string;
  /** What it does. */
  readonly does: string;
  /** What it costs. */
  readonly costs: string;
}

/** The two cards of the step, in this order. */
export const MODE_OPTIONS: readonly ModeOption[] = [
  {
    mode: 'auto',
    title: MODE_WORDS.auto,
    does: 'כל אות מהאסטרטגיה הופך מיד לפקודה בתת-החשבון שלכם, בלי שתאשרו אותה.',
    costs:
      'הבוט סוחר ב-100% מהיתרה שבתת-החשבון, גם כשאתם לא מול המסך. הפקודה היא פקודת שוק, ועלולה להתבצע במחיר שונה מזה שבאות.',
  },
  {
    mode: 'manual',
    title: MODE_WORDS.manual,
    does: 'כל אות מגיע אליכם כהצעה באתר, ואתם מאשרים אותה או מדלגים עליה.',
    costs:
      'הצעה שלא אושרה לא נשלחת לבורסה, והפוזיציה נשארת פתוחה כמות שהיא. ככל שעובר זמן, המחיר יכול להיות רחוק ממחיר האות.',
  },
];

/** The link on the bot's page that opens the dialog. */
export const MODE_CHANGE_LINK = 'שינוי מצב המסחר';

/** The dialog that changes the mode: one for both ways (docs/design/data-pages.md). */
export const modeDialogTitle = (to: ConnectionMode, botName: string): string =>
  to === 'auto'
    ? `להעביר את הבוט ${botName} למסחר אוטומטי?`
    : `להעביר את הבוט ${botName} למסחר ידני?`;
export const MODE_DIALOG_CONFIRM: Readonly<Record<ConnectionMode, string>> = {
  auto: 'מעבר למסחר אוטומטי',
  manual: 'מעבר למסחר ידני',
};
export const MODE_DIALOG_BODY: Readonly<Record<ConnectionMode, string>> = {
  auto: 'מהאות הבא הבוט יסחר ב-100% מהיתרה בלי שתאשרו. כדי לאשר שזה אתם, הזינו את הסיסמה.',
  manual:
    'מעכשיו כל אות יגיע אליכם כהצעה. הצעה שלא תאשרו לא תישלח לבורסה, והיא ממתינה לכם בלי מגבלת זמן.',
};
export const MODE_DIALOG_CONSEQUENCE: Readonly<Record<ConnectionMode, string>> = {
  auto: 'הבוט יפעל גם כשאתם לא באתר, וכל פקודה שיבצע היא באחריותכם.',
  manual: 'מכירה שלא אושרה משאירה את הפוזיציה פתוחה, והיא באחריותכם.',
};
export const MODE_CHANGED_ANNOUNCEMENT: Readonly<Record<ConnectionMode, string>> = {
  auto: 'מצב המסחר שונה לאוטומטי',
  manual: 'מצב המסחר שונה לידני',
};
/** A Google-only account has no password to prove: it adds one first. */
export const MODE_NEEDS_PASSWORD =
  'החשבון הזה נכנס עם Google ואין לו סיסמה. צריך להוסיף סיסמה לפני מעבר למסחר אוטומטי.';
