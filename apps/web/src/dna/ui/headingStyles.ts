/** The heading of a section of the visitor's page (`h2`): the DNA's section size, in Rubik and not in the display face (docs/design.md, rule 3). A whole class name, so that Tailwind finds it here. */
export const SECTION_HEADING = 'text-section font-semibold';

/** A heading inside a card of the visitor's page (`h3`): the field size, semibold. */
export const CARD_HEADING = 'text-field font-semibold';

/**
 * What a heading needs to be a place a link lands (the visitor's bar, `jumpToSection`): the focus can reach it without making it a
 * tab stop (the heading also carries `tabIndex={-1}`), no outline is drawn on a heading, and the floating bar - 66 px and the 14 px
 * above it, so its lower edge is 80 px down - does not cover it once it is scrolled to the top of the screen. The page already keeps
 * 72 px (`scroll-padding-top`, `globals.css`) and this adds 32: the heading stops 104 px down, 24 px under the bar.
 */
export const JUMP_TARGET = 'scroll-mt-8 outline-none';
