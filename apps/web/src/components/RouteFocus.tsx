import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { focusPageHeading } from '../hooks/focusPageHeading.js';

/**
 * Moves focus to the page's heading after a client-side route change. A page load does this for
 * free; here the link that was pressed disappears with the old page, focus falls back to the top of
 * the document, a screen reader says nothing about the new page, and the scroll position of the old
 * one is kept. Only the path counts: `?step=` and the like are a page's own business.
 *
 * Render it AFTER the routes, so a page that already put focus in its content - an autofocused
 * field, a heading of its own (`useFocusOnMount`) - has done so before this looks, and is left alone.
 * The first render is the page load: nothing to do.
 */
export const RouteFocus = () => {
  const { pathname } = useLocation();
  const loaded = useRef(false);

  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    const main = document.querySelector('main');
    if (main === null || main.contains(document.activeElement)) return;
    focusPageHeading();
  }, [pathname]);

  return null;
};
