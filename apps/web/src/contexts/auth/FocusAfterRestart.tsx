import { useEffect } from 'react';
import { focusPageHeading } from '../../lib/focusPageHeading.js';

/**
 * Starts the page's content again from nothing. For after the person at the screen changed: a sign-out, or
 * another account, and the keyboard user whose control just vanished must not be left on the page's top.
 */
export const FocusAfterRestart = () => {
  useEffect(() => {
    focusPageHeading();
  }, []);
  return null;
};
