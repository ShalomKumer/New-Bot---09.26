/**
 * The tab a key moves to (docs/design/account.md, round 1): the arrow that points the way the page reads goes to the next tab, the
 * other one to the previous, both wrap round; Home and End go to the ends. `undefined` for a key that is not the tabs' own, so the
 * caller leaves it alone. In a right-to-left page the left arrow is "forward" - the way the eye moves along the strip.
 */
export const nextTabIndex = (
  key: string,
  current: number,
  count: number,
  rtl: boolean,
): number | undefined => {
  if (count === 0) return undefined;
  const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
  const backward = rtl ? 'ArrowRight' : 'ArrowLeft';
  if (key === forward) return (current + 1) % count;
  if (key === backward) return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return undefined;
};

/**
 * Whether the strip reads right to left: the nearest `dir` above it, then the document's. The site is Hebrew, so a page that says
 * nothing is right to left; only an explicit `ltr` turns the arrows round.
 */
export const readsRightToLeft = (element: Element): boolean =>
  (element.closest('[dir]')?.getAttribute('dir') ?? document.documentElement.dir) !== 'ltr';

/** The id of the tab `id` of a strip whose ids start with `base` (a value of `useId`, so two strips never share one). */
export const tabDomId = (base: string, id: string): string => `${base}-tab-${id}`;

/** The id of the panel that belongs to tab `id`: what the tab names with `aria-controls` while it is the chosen one. */
export const panelDomId = (base: string, id: string): string => `${base}-panel-${id}`;
