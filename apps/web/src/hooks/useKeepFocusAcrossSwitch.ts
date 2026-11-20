import { useEffect, useRef, type FocusEvent } from 'react';

/**
 * A list that is drawn two ways - rows of buttons beside a panel on a wide screen, links or cards on a phone - has a different element
 * for the same record in each, so a window that crosses the width unmounts the one that has the focus and drops the focus to the page
 * (iron rule A3). This puts it back on the same record in the new drawing.
 *
 * Spread the result on the element that holds the list. `domIdOf` names the DOM id the record has in BOTH drawings (a record's row, or
 * the card that holds the control that had the focus), and the focus goes back only when it was lost with the switch: a person who
 * moved on to something else, or clicked away, is left where they are.
 */
export const useKeepFocusAcrossSwitch = (
  wide: boolean,
  domIdOf: (element: HTMLElement) => string | null,
) => {
  const focusedId = useRef<string | null>(null);
  const wasWide = useRef(wide);

  useEffect(() => {
    if (wasWide.current === wide) return;
    wasWide.current = wide;
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (lost && focusedId.current !== null) document.getElementById(focusedId.current)?.focus();
  }, [wide]);

  return {
    onFocus: (event: FocusEvent<HTMLElement>) => {
      focusedId.current = domIdOf(event.target);
    },
    // A blur of an element that is still there is a person moving on; an element that was removed fires no blur at all.
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (event.target.isConnected) focusedId.current = null;
    },
  };
};
