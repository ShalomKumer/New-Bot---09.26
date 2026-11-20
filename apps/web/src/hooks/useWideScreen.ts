import { useSyncExternalStore } from 'react';

/**
 * From this width on, a list of people or messages has its panel beside it (docs/design.md, rule 18). The number is written here and
 * nowhere else: a page takes its layout from `useWideScreen`, not from a breakpoint of its own, so the two can never disagree.
 */
export const WIDE_SCREEN_MIN_PX = 900;
const QUERY = `(min-width: ${String(WIDE_SCREEN_MIN_PX)}px)`;

/** Where the browser can tell the width; a test environment that cannot has the narrow layout. */
const canMatch = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/** Tells `notify` when the window crosses the width, and returns the way to stop; nothing to listen to where the browser cannot tell the width. */
const subscribe = (notify: () => void): (() => void) => {
  if (!canMatch()) return () => undefined;
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
};

/** Whether the window is wide enough now. */
const snapshot = (): boolean => canMatch() && window.matchMedia(QUERY).matches;

/**
 * Whether the screen is wide enough for a panel beside a list. Read from the browser before the first paint (no frame of the narrow
 * layout on a wide screen), and told again when the window crosses the width. Narrow where the browser cannot say.
 */
export const useWideScreen = (): boolean => useSyncExternalStore(subscribe, snapshot, () => false);
