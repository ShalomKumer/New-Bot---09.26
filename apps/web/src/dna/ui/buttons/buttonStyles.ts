// The looks of the DNA's buttons and text actions (docs/design.md, "Shape, cards and motion" and rules 8 and 9). They are strings so
// that a link can wear them too (`<Link className={buttonClassName('outline')}>`); the components that use them are Button and TextButton.

export type ButtonVariant = 'primary' | 'outline' | 'outline-thick' | 'danger';

/** `regular` is the button of the pages, 52 px; `compact` is for the bar at the top, 44 px (the least a target may be, rule 8), the label in the label size. */
export type ButtonSize = 'regular' | 'compact';

const sizes: Record<ButtonSize, string> = {
  regular: 'min-h-(--h-button) px-6 py-2 text-field',
  compact: 'min-h-11 px-5 py-1.5 text-label',
};

// A pill, 52 px high (a field is 50), the label in Rubik 16 px semibold. A filled button has a transparent border: in Windows'
// forced-colours mode the shadow that draws its shelf is dropped and the fill is replaced, and the border is what keeps its edge.
const base =
  'press-motion inline-flex select-none items-center justify-center gap-2.5 rounded-full border font-semibold no-underline';

// Each variant pins its unavailable look against its own hover with a compound variant: a rule of two states that are both
// true must not let the hover win (the unavailable control stays as it was, see Button).
const variants: Record<ButtonVariant, string> = {
  // The orange: the one filled button of a screen (rule 9). It stands on a 3 px shelf and sinks into it when pressed; unavailable
  // (sending, or refused) it stays sunk. The edge of the fill is not 3:1 on the page in light, so the label and the shelf carry it.
  primary:
    'border-transparent bg-cta text-on-cta shadow-[0_3px_0_var(--color-cta-press)] ' +
    'hover:-translate-y-px hover:shadow-[0_4px_0_var(--color-cta-press)] ' +
    'active:translate-y-0.5 active:shadow-[0_1px_0_var(--color-cta-press)] ' +
    'aria-disabled:translate-y-0.5 aria-disabled:shadow-[0_1px_0_var(--color-cta-press)] ' +
    'aria-disabled:hover:translate-y-0.5 aria-disabled:hover:shadow-[0_1px_0_var(--color-cta-press)]',
  // For deleting only, never for turning something off (rule 9): the same shelf, in the red's own tokens. The fill goes to the
  // hover and pressed fills, which are further from the white label each time, and never to an opacity.
  danger:
    'border-transparent bg-danger text-on-danger shadow-[0_3px_0_var(--color-danger-press)] ' +
    'hover:-translate-y-px hover:bg-danger-hover hover:shadow-[0_4px_0_var(--color-danger-press)] ' +
    'active:translate-y-0.5 active:bg-danger-press active:shadow-[0_1px_0_var(--color-danger-press)] ' +
    'aria-disabled:translate-y-0.5 aria-disabled:bg-danger aria-disabled:shadow-[0_1px_0_var(--color-danger-press)] ' +
    'aria-disabled:hover:translate-y-0.5 aria-disabled:hover:bg-danger aria-disabled:hover:shadow-[0_1px_0_var(--color-danger-press)] ' +
    'aria-disabled:active:bg-danger',
  // Everything else: a row's button, a form's button next to the orange, "ביטול".
  outline:
    'border-[1.5px] border-line-strong bg-transparent text-ink hover:bg-surface-2 ' +
    'aria-disabled:text-muted aria-disabled:hover:bg-transparent',
  // A confirmation that turns something off (rule 10): the same outline, thicker and in ink, and not red.
  'outline-thick':
    'border-2 border-ink bg-transparent text-ink hover:bg-surface-2 ' +
    'aria-disabled:text-muted aria-disabled:hover:bg-transparent',
};

/** The classes of a button, for a link that should look like one (`<Link className={buttonClassName()}>`). */
export const buttonClassName = (
  variant: ButtonVariant = 'primary',
  className = '',
  size: ButtonSize = 'regular',
): string => `${base} ${sizes[size]} ${variants[variant]} ${className}`.trim();

export type TextActionTone = 'link' | 'danger';

const tones: Record<TextActionTone, string> = {
  link: 'text-link',
  // The small red words in a row ("מחיקה", "ניתוק"): 6.54:1 on a card in light and 7.22:1 in dark.
  danger: 'text-danger-text',
};

/**
 * A quiet action that is a word, not a pill ("שינוי שם", "מחיקה", "ביטול"): 44 px high so it can be pressed, and its neighbours do
 * not overlap. Unavailable it turns muted and stays in the tab order, like a button.
 */
export const textActionClassName = (tone: TextActionTone = 'link', className = ''): string =>
  `inline-flex min-h-11 cursor-pointer items-center self-center rounded-full bg-transparent px-2.5 text-small font-semibold underline-offset-4 hover:underline aria-disabled:cursor-not-allowed aria-disabled:text-muted aria-disabled:hover:no-underline ${tones[tone]} ${className}`.trim();

/**
 * A link inside a sentence (rule 8): coloured, underlined, and with a 44 px target made of an invisible area about 14 px above and
 * below the words, so no line of text moves and the focus ring stays around the words themselves.
 */
export const inlineLinkClassName =
  "relative font-semibold text-link underline decoration-[1.5px] underline-offset-[3px] after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-['']";
