import { useEffect, useRef } from 'react';

/**
 * A ref for a heading (with `tabIndex={-1}`) that takes focus when it appears. In a flow whose
 * screens swap in place, the control the user just pressed disappears; without this, focus falls
 * back to the top of the page and a screen reader says nothing about the new screen.
 */
export const useFocusOnMount = <T extends HTMLElement>() => {
  const ref = useRef<T>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return ref;
};
