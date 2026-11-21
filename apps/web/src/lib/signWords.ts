/**
 * Whose count the number in the bar is: a person's own conversations with a new answer, or - for an admin with two-factor - the
 * conversations that wait for the support (docs/design/support-thread.md).
 */
export type SignKind = 'person' | 'operator';

/**
 * The words of the number in the bar, for a screen reader (the number itself is hidden from it, so it is not read twice). The API
 * counts conversations, not replies, so the words say conversations (H1: nothing is claimed that the number does not hold).
 */
export const signWords = (kind: SignKind, count: number): string => {
  if (kind === 'person') {
    return count === 1 ? 'פנייה אחת עם תשובה חדשה' : `${String(count)} פניות עם תשובה חדשה`;
  }
  return count === 1
    ? 'פנייה אחת ממתינה לתשובה שלכם'
    : `${String(count)} פניות ממתינות לתשובה שלכם`;
};
