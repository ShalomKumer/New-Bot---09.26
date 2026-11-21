import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { handoffOf } from '../../lib/focusHandoff.js';

/**
 * Moves focus to the page's heading after a client-side route change. A page load does this for
 * free; here the link that was pressed disappears with the old page, focus falls back to the top of
 * the document, a screen reader says nothing about the new page, and the scroll position of the old
 * one is kept. Only the path counts: `?step=` and the like are a page's own business. A navigation that hands the focus over
 * (`lib/focusHandoff.ts`) is left alone: the next page puts it where it belongs once its data is there.
 *
 * Render it AFTER the routes, so a page that already put focus in its content - an autofocused
 * field, a heading of its own (`useFocusOnMount`) - has done so before this looks, and is left alone.
 * The first render is the page load: nothing to do. (The path it started on is remembered, rather
 * than "has the effect run once": `StrictMode` runs every effect twice in development, and a flag
 * would take the focus on the page load there only.)
 */
export const RouteFocus = () => {
  const { pathname, state } = useLocation();
  const previous = useRef(pathname);
  // A navigation that hands the focus to something of the next page's own (the row of the conversation just left) is not ours to take.
  const handedOver = handoffOf(state) !== null;

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (handedOver) return;
    const main = document.querySelector('main');
    if (main === null || main.contains(document.activeElement)) return;
    focusPageHeading();
  }, [pathname, handedOver]);

  return null;
};
