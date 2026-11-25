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
import { useAuth } from './AuthContext.js';
import { useProposalsClient } from './ProposalsClientContext.js';

export interface WaitingProposalsValue {
  /** How many proposals wait for the person: the number on the link "בוטים". 0 while it is not known, and after an error. */
  readonly count: number;
  /** The bots that have a proposal waiting (a bot has at most one): the rows of the home and of the bots page mark these. */
  readonly connectionIds: ReadonlySet<string>;
  /** Asks again now: after a proposal was approved or skipped. Never announced. */
  readonly refresh: () => void;
}

const WaitingProposalsContext = createContext<WaitingProposalsValue | undefined>(undefined);

const NONE: ReadonlySet<string> = new Set<string>();

/**
 * What waits for a decision (docs/design/data-pages.md, rule 27): read when a page loads - on every navigation, and on `refresh()` - and
 * never announced live, because a proposal that arrives while a page is open does not appear (the design leaves that on purpose). Only a
 * signed-in account with a verified address asks: the route is closed to the rest, and a question that is sure to be refused would be
 * asked on every navigation. The last request wins, an error is silent (the sign is hidden and the next navigation asks again), and it
 * lives below the sign-in, so a change of person rebuilds it and nothing of the last one stays (iron rule S9).
 */
export const WaitingProposalsProvider = ({ children }: { readonly children: ReactNode }) => {
  const { user, loading } = useAuth();
  const client = useProposalsClient();
  const location = useLocation();
  const asks = !loading && user !== null && user.emailVerified;
  const [ids, setIds] = useState<readonly string[]>([]);
  // The number of the latest request: an answer with an older one is dropped.
  const latest = useRef(0);

  const load = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    if (!asks) return;
    client
      .listWaiting()
      .then((proposals) => {
        if (latest.current === mine) setIds(proposals.map((proposal) => proposal.connectionId));
      })
      .catch(() => {
        if (latest.current === mine) setIds([]);
      });
  }, [asks, client]);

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

  const value = useMemo<WaitingProposalsValue>(
    () => ({
      count: asks ? ids.length : 0,
      connectionIds: asks ? new Set(ids) : NONE,
      refresh: load,
    }),
    [asks, ids, load],
  );
  return (
    <WaitingProposalsContext.Provider value={value}>{children}</WaitingProposalsContext.Provider>
  );
};

/** What waits for the person; only inside its provider. */
export const useWaitingProposals = (): WaitingProposalsValue => {
  const context = useContext(WaitingProposalsContext);
  if (context === undefined) {
    throw new Error('useWaitingProposals must be used within a WaitingProposalsProvider');
  }
  return context;
};
