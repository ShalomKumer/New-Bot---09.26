import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import type { SignKind } from '../lib/signWords.js';
import { useAdminMessagesClient } from './AdminMessagesClientContext.js';
import { useAuth } from './AuthContext.js';
import { useThreadsClient } from './ThreadsClientContext.js';

export interface UnreadCountValue {
  /** The number in the bar; 0 while nothing waits, while it is not known, and after an error (the sign is then not shown). */
  readonly count: number;
  /** Whose number it is: the person's own new answers, or the conversations that wait for the support. */
  readonly kind: SignKind;
  /** Asks again now: after a conversation was read or a reply was sent. Never announced. */
  readonly refresh: () => void;
}

const UnreadCountContext = createContext<UnreadCountValue | undefined>(undefined);

/** A count from the API that is not a whole number of at least one is no count: the sign is not shown for it. */
const sane = (value: number): number => (Number.isInteger(value) && value > 0 ? value : 0);

/**
 * The number in the bar (docs/design/support-thread.md, rule 23): read when a page loads - on every navigation, and on `refresh()` - and
 * never announced live, because the conversation is asynchronous and the design promises no chat. The count that matches the person is
 * asked: an admin with two-factor gets the conversations that wait for the support; any other signed-in account - verified or not -
 * gets its own new answers; nobody signed in asks nothing. The last request wins, so a slow answer of an earlier page cannot overwrite
 * the one that follows a "read". An error is silent: the sign is hidden and nothing is said, and the next navigation asks again.
 * It lives below the sign-in, so a change of person rebuilds it and nothing of the last one stays (iron rule S9).
 */
export const UnreadCountProvider = ({ children }: { readonly children: ReactNode }) => {
  const { user, loading } = useAuth();
  const threads = useThreadsClient();
  const admin = useAdminMessagesClient();
  const location = useLocation();
  const kind: SignKind = user?.role === 'admin' && user.twoFactorEnabled ? 'operator' : 'person';
  const signedIn = !loading && user !== null;
  const [count, setCount] = useState(0);
  // The number of the latest request: an answer with an older one is dropped.
  const latest = useRef(0);

  const load = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    // Nobody signed in: nothing is asked, and the number shown is 0 (below), so no state is set here.
    if (!signedIn) return;
    const asked = kind === 'operator' ? admin.waitingCount() : threads.newCount();
    asked
      .then((value) => {
        if (latest.current === mine) setCount(sane(value));
      })
      .catch(() => {
        if (latest.current === mine) setCount(0);
      });
  }, [signedIn, kind, admin, threads]);

  useEffect(() => {
    load();
    // Asked again for every navigation, even to the same address (the key): a page that loads reads the number.
  }, [load, location.key]);

  // Whatever is still in flight when this goes away (a person changed, the app was rebuilt) is dropped.
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  const value = useMemo<UnreadCountValue>(
    () => ({ count: signedIn ? count : 0, kind, refresh: load }),
    [signedIn, count, kind, load],
  );
  return <UnreadCountContext.Provider value={value}>{children}</UnreadCountContext.Provider>;
};

/** The number in the bar; only inside its provider. */
export const useUnreadCount = (): UnreadCountValue => {
  const context = useContext(UnreadCountContext);
  if (context === undefined) {
    throw new Error('useUnreadCount must be used within an UnreadCountProvider');
  }
  return context;
};
