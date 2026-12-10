import type { MouseEvent } from 'react';

/**
 * Takes a click on a link of the visitor's bar to the heading it names: scrolls it to the top and puts the focus on it, so a keyboard
 * or screen-reader user lands where the page now is and not where the link was (the same move as the index of a document,
 * `DocumentIndex`). The router reads a bare hash link as a navigation of its own, so the move is made here. A click that opens the link
 * elsewhere (a new tab, a new window) keeps its own meaning, and so does a heading that is not on the page: the plain `href` is left
 * to do what it can. Returns whether the jump was made, so the caller can close what it opened (the menu).
 */
export const jumpToSection = (event: MouseEvent<HTMLAnchorElement>, id: string): boolean => {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
    return false;
  }
  const heading = document.getElementById(id);
  if (heading === null) return false;

  event.preventDefault();
  heading.scrollIntoView?.({ block: 'start' });
  heading.focus({ preventScroll: true });
  return true;
};
