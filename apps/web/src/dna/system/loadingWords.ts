/** The word of every loading screen, and the two lines of a load that takes long (docs/design/system-pages.md, rule 5). */
export const LOADING_WORD = 'טוען';
export const LONG_LOAD_TEXT = 'זה לוקח יותר מהרגיל.';
export const REFRESH_LABEL = 'רענון';

/** What a screen reader is told while the screen loads: the word, and once it takes long, the line that says so as well. */
export const loadingAnnouncement = (slow: boolean): string =>
  slow ? `${LOADING_WORD}. ${LONG_LOAD_TEXT}` : LOADING_WORD;
