// The looks of the bar at the top (docs/design/home.md, "The signed-in header"): every target 44 px or more, the current page a dark
// pill, a hover the light fill (so the two never look alike), and the widths at which the links leave the bar for the menu.

/** A round icon button of the bar (the theme switch, the menu button). */
export const iconButton =
  'press-motion flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface-2 hover:text-ink';

/** A word of the bar that is a button: the sign-out. */
export const barButton =
  'press-motion inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full px-3.5 text-label font-semibold text-muted hover:bg-surface-2 hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

/** A link of the bar itself, as a pill. The current page is the dark one (`aria-current`). */
export const barLink =
  'press-motion min-h-11 shrink-0 items-center rounded-full px-4 text-label font-semibold text-ink hover:bg-surface-2 aria-[current=page]:bg-ink aria-[current=page]:text-surface aria-[current=page]:hover:bg-ink';

/** A row of the open menu on a narrow screen: 48 px, the current page the light fill and a heavier weight. */
export const menuRow =
  'flex min-h-12 items-center rounded-alert px-4 text-field font-medium text-ink hover:bg-surface-2 aria-[current=page]:bg-surface-2 aria-[current=page]:font-semibold';

/**
 * Where the links leave the menu and sit in the bar. A regular person's two fit from 720 px; an admin's six (and the name and the
 * way out) need 1040 px, so below it they stay in the menu. The name of the person leaves the bar below 720 px (it is in the menu).
 */
export const PLACE = {
  regular: {
    link: 'hidden min-[720px]:inline-flex',
    menuButton: 'min-[720px]:hidden',
    menu: 'min-[720px]:hidden',
  },
  many: {
    link: 'hidden min-[1040px]:inline-flex',
    menuButton: 'min-[1040px]:hidden',
    menu: 'min-[1040px]:hidden',
  },
} as const;

/** More links than this and the bar is too narrow for them below 1040 px. */
export const MOST_LINKS_IN_A_NARROW_BAR = 3;
