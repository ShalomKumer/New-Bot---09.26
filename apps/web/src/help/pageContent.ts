/** The words of the help page that are not questions and answers (those are `content.ts`): its title, the index and the end card. */
export const HELP_TITLE = 'עזרה';

/** The name of the index of the groups for a screen reader (the navigation, in the bar and beside the text). */
export const HELP_INDEX_LABEL = 'קבוצות העזרה';

/** The word before "N מתוך M" in the bar of the index on a phone ("קבוצה 2 מתוך 4"). */
export const HELP_INDEX_UNIT = 'קבוצה';

/** How many questions a group holds, in words: the figure beside its row in the index is for the eye, these are what is read aloud. */
export const questionsWord = (count: number): string =>
  count === 1 ? 'שאלה אחת' : `${count} שאלות`;

/** The way out at the end of the page, for someone who did not find the answer (the sign-in card, with Or peeking over it). */
export const HELP_END = {
  heading: 'לא מצאתם תשובה?',
  text: 'כתבו לנו, וננסה לעזור. גם מי שלא מצליח להיכנס יכול לכתוב.',
  button: 'יצירת קשר',
} as const;
