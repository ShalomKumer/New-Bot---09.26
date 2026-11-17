import { useEffect, useState } from 'react';

/**
 * Whether `delayMs` have passed since the component appeared: false at first, true from then on. The timer is cleared when the
 * component goes, so a screen that is gone is never touched (the full-window check shows nothing for 400 ms, a load says it is
 * taking long after 8 seconds).
 */
export const useAfter = (delayMs: number): boolean => {
  const [passed, setPassed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setPassed(true), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs]);

  return passed;
};
