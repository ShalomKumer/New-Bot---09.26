/** The heading of a section of the visitor's page (`h2`): the DNA's section size, in Rubik and not in the display face (docs/design.md, rule 3). A whole class name, so that Tailwind finds it here. */
export const SECTION_HEADING = 'text-section font-semibold';

/** A heading inside a card of the visitor's page (`h3`): the field size, semibold. */
export const CARD_HEADING = 'text-field font-semibold';

/**
 * What a heading needs to be a place a link lands (the visitor's bar, `jumpToSection`): the focus can reach it without making it a
 * tab stop (the heading also carries `tabIndex={-1}`) and no outline is drawn on a heading. The room under the floating bar is the
 * page's: while the bar is there `globals.css` keeps 104 px above whatever is scrolled to, 24 px under the bar's lower edge.
 */
export const JUMP_TARGET = 'outline-none';
