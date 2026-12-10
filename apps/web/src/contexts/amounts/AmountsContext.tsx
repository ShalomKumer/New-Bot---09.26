import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../AuthContext.js';

/** What the pages need to know about the eye button of the bar. */
export interface AmountsContextValue {
  /** The amounts of the person's money are drawn as dots right now. */
  readonly hidden: boolean;
  /** The last press could not be saved on the account: it holds for this page only, and a reload brings back what the account says. */
  readonly notSaved: boolean;
  /** Presses the eye: hides the amounts, or shows them again, at once - the account is written behind it. */
  readonly toggle: () => void;
}

/** Without a provider (a test of one card, a page of a visitor) nothing is hidden and a press does nothing. */
export const AmountsContext = createContext<AmountsContextValue>({
  hidden: false,
  notSaved: false,
  toggle: () => undefined,
});

/**
 * The choice to hide the amounts of money (2026-12-10): it lives on the account, so it follows the person to every device (the web app keeps
 * nothing on a device but the theme, iron rule S9), and it sits BELOW `AuthProvider`, so a different person who signs in on the same device
 * starts from their own account and never from the last one's.
 *
 * A press changes the page at once and writes the account behind it. If the write fails the page keeps what the person pressed and says that
 * it was not saved - a hidden amount is never shown again by a failure, in front of whoever is watching the screen. The state of a press
 * that is no longer the newest is dropped, so two quick presses cannot leave the page and the account disagreeing.
 */
export const AmountsProvider = ({ children }: { readonly children: ReactNode }) => {
  const { user, setHideAmounts } = useAuth();
  const [pressed, setPressed] = useState<boolean | null>(null);
  const [notSaved, setNotSaved] = useState(false);
  const newest = useRef(0);

  const hidden = pressed ?? user?.hideAmounts ?? false;

  const toggle = useCallback(() => {
    const next = !hidden;
    const mine = ++newest.current;
    setPressed(next);
    setNotSaved(false);
    setHideAmounts(next).then(
      () => {
        // The account says it now: the person's own record carries the choice, so the page's own copy of it is not needed.
        if (newest.current === mine) setPressed(null);
      },
      () => {
        if (newest.current === mine) setNotSaved(true);
      },
    );
  }, [hidden, setHideAmounts]);

  const value = useMemo(() => ({ hidden, notSaved, toggle }), [hidden, notSaved, toggle]);

  return <AmountsContext.Provider value={value}>{children}</AmountsContext.Provider>;
};

/** Whether the amounts are hidden, whether the last press was saved, and the press. */
export const useAmounts = (): AmountsContextValue => useContext(AmountsContext);
