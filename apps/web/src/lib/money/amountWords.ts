/**
 * The words that an amount of money is written with, in one place: the card of a number, the home's row and the operator's page all say
 * "nothing yet", a gain and a loss in the same words (rule 25 of docs/design/data-pages.md).
 */

/** A number that has not happened yet: never "0", which would say that something happened and came to nothing. */
export const NOT_YET = 'אין עדיין';

/** The minus sign proper (U+2212), not a hyphen: a hyphen in front of a figure breaks away from it at the end of a line. */
export const MINUS_SIGN = '−';

/** A value is smaller than the last digit the page shows: the page says so instead of showing "0". */
export const LESS_THAN = 'פחות מ־';

/** The text of an amount that could not be read: the page shows no number rather than a guessed one. */
export const CANNOT_SHOW_AMOUNT = 'לא ניתן להציג את הסכום';

/** What a signed result is called, beside its arrow and its sign (rule 4 of docs/design.md: never the colour alone). */
export const RESULT_WORDS = {
  gain: 'רווח',
  loss: 'הפסד',
  zero: 'ללא רווח או הפסד',
  gainBelow: 'רווח של פחות מ־',
  lossBelow: 'הפסד של פחות מ־',
} as const;
