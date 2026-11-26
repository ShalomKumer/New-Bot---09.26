// The words about what waits for the person's decision, of both kinds: a proposal of a manual bot, and an order that waits after its exchange
// did not answer.

/** The sign on the link "בוטים" and the badge on the menu button: read once, said in words. It promises no kind and no time limit. */
export const waitingSignWords = (count: number): string =>
  count === 1 ? 'פעולה אחת ממתינה להחלטתכם' : `${String(count)} פעולות ממתינות להחלטתכם`;
