import { useEffect, useState } from 'react';

/**
 * A countdown for a "try again in N seconds" button, mirroring a cooldown the API enforces.
 * `start(seconds)` begins (or restarts) it; `remaining` ticks down once a second to 0.
 */
export const useCooldown = () => {
  const [remaining, setRemaining] = useState(0);
  const counting = remaining > 0;

  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setRemaining((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  return { remaining, counting, start: setRemaining };
};
