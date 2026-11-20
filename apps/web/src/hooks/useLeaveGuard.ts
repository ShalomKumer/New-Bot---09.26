import { useCallback, useRef } from 'react';
import { useBlocker } from 'react-router';
import { useAuth } from '../contexts/AuthContext.js';

/**
 * Holds a person at a page that has changes that are not saved, until they say whether to leave (docs/design/foundations.md, ADR-2). Any
 * navigation inside the app is held - a link, the header, Back - and `asking` is then true, for the page to open its question: `stay`
 * keeps the person here, `leave` lets the navigation through. It does not see a reload or a closed tab (the router cannot), and the
 * site adds nothing for them.
 *
 * It never holds a person who is no longer signed in (iron rule S9): a sign-out - from the header, from another tab, or after a 401 -
 * is not a leaving that a draft may stop, and no draft of the last account may stay on a screen the next person can reach. And the
 * leaving the page itself asks for (after a save, or a confirmed cancel) goes through `leaveFreely`, which lifts the guard first: the
 * guard would otherwise still see the draft it has just saved.
 */
export const useLeaveGuard = (dirty: boolean) => {
  const { user } = useAuth();
  const signedIn = user !== null;
  const released = useRef(false);

  const shouldBlock = useCallback(() => dirty && signedIn && !released.current, [dirty, signedIn]);
  const blocker = useBlocker(shouldBlock);

  /** Keeps the person on the page. */
  const stay = () => {
    if (blocker.state === 'blocked') blocker.reset();
  };
  /** Lets the held navigation through. */
  const leave = () => {
    if (blocker.state === 'blocked') blocker.proceed();
  };
  /** Goes where the page itself decided to go, without asking: `go` is the navigation. */
  const leaveFreely = (go: () => void) => {
    released.current = true;
    try {
      go();
    } finally {
      // The router asks the blocker while it starts the navigation, so the guard can be on again as soon as `go` returns.
      released.current = false;
    }
  };

  return { asking: blocker.state === 'blocked', stay, leave, leaveFreely };
};
