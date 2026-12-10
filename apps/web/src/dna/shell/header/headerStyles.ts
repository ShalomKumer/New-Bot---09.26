// The looks of the bar at the top (docs/design/home.md, "The signed-in header"): every target 44 px or more, the current page a dark
// pill, a hover the light fill (so the two never look alike), and the widths at which the links leave the bar for the menu.

/** A round icon button of the bar (the theme switch, the menu button). */
export const iconButton =
  'press-motion flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink';

/**
 * A word of the bar that is a button: the sign-out. It has no display of its own: like a link of the bar, it sits where `PLACE` puts
 * it (`PLACE[place].link`), so it leaves the bar for the menu at the width where the links do.
 */
export const barButton =
  'press-motion min-h-11 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-label font-semibold text-muted hover:bg-surface-2 hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

/** A link of the bar itself, as a pill. The current page is the dark one (`aria-current`). */
export const barLink =
  'press-motion min-h-11 shrink-0 items-center rounded-full px-4 text-label font-semibold text-ink hover:bg-surface-2 aria-[current=page]:bg-ink aria-[current=page]:text-surface aria-[current=page]:hover:bg-ink';

/** A row of the open menu on a narrow screen: 48 px, the current page the light fill and a heavier weight. */
export const menuRow =
  'flex min-h-12 items-center rounded-alert px-4 text-field font-medium text-ink hover:bg-surface-2 aria-[current=page]:bg-surface-2 aria-[current=page]:font-semibold';

/** The sign-out as the last row of the open menu: the look of a link's row, but a button - it does something, it goes nowhere. */
export const menuButtonRow = `${menuRow} w-full cursor-pointer aria-disabled:cursor-not-allowed aria-disabled:opacity-60`;

/**
 * Where the links leave the menu and sit in the bar, by how many there are. One link - an account that has not verified its address, which
 * has only its conversations - fits from 720 px. A verified person's three (the strategies, the bots and "הפניות שלי", with a number
 * on the last) with the name and the way out need 880 px at their widest (a 27-character name and a two-digit number, measured
 * in the browser with a bell beside the number, which the sign no longer has: 880 px is now an upper bound), so they sit in the bar
 * from 900 px and are in the menu below it. An admin's six need 1040 px with a short name, and
 * the name is cut shorter below 1280 px (`AccountLink`). The name of the person leaves the bar below 720 px (it is in the menu).
 */
export const PLACE = {
  regular: {
    link: 'hidden min-[720px]:inline-flex',
    menuButton: 'min-[720px]:hidden',
    menu: 'min-[720px]:hidden',
  },
  three: {
    link: 'hidden min-[900px]:inline-flex',
    menuButton: 'min-[900px]:hidden',
    menu: 'min-[900px]:hidden',
  },
  many: {
    link: 'hidden min-[1040px]:inline-flex',
    menuButton: 'min-[1040px]:hidden',
    menu: 'min-[1040px]:hidden',
  },
} as const;

/** Which row of `PLACE` a bar with this many links takes. */
export const placeOf = (linkCount: number): keyof typeof PLACE =>
  linkCount > 3 ? 'many' : linkCount === 3 ? 'three' : 'regular';
