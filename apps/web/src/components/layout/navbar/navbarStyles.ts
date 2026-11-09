/** A round icon button of the bar (the theme switch, the menu button). */
export const iconButton =
  'flex size-10 items-center justify-center rounded-full text-ink-muted transition-colors ' +
  'hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-accent';

/** A link of the bar itself, as a pill. */
export const navLinkBase =
  'shrink-0 rounded-full px-3 py-1.5 text-sm font-medium tracking-tight text-ink-muted transition-colors hover:bg-surface-secondary hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

/**
 * Where the links leave the menu and sit in the bar itself. A regular user's two links fit from `sm`; an admin's
 * six (and the name, and the way out) need about 770px, so below `lg` they stay in the menu - between 640 and 768
 * the bar would otherwise be wider than the screen.
 */
export const INLINE_FROM = {
  sm: { link: 'hidden sm:inline', menuButton: 'sm:hidden', menu: 'sm:hidden' },
  lg: { link: 'hidden lg:inline', menuButton: 'lg:hidden', menu: 'lg:hidden' },
} as const;
/** More links than this and the bar is too narrow for them below `lg`. */
export const MAX_LINKS_INLINE_FROM_SM = 3;

/** A link inside the open menu on a narrow screen. */
export const menuLink =
  'flex h-11 items-center rounded-xl px-3 text-base font-medium tracking-tight text-ink transition-colors hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
