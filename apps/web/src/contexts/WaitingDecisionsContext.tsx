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
import { useHeldOrdersClient } from './HeldOrdersClientContext.js';
import { useProposalsClient } from './ProposalsClientContext.js';

export interface WaitingDecisionsValue {
  /** How many actions wait for the person, both kinds: the number on the link "בוטים". 0 while it is not known, and after an error. */
  readonly count: number;
  /** How many of them are proposals of manual bots, and how many are orders that wait after their exchange did not answer. */
  readonly proposalCount: number;
  readonly heldCount: number;
  /** The bots that have a proposal waiting: the rows of the home and of the bots page mark these. */
  readonly proposalBotIds: ReadonlySet<string>;
  /** The bots that have an order waiting for the person. */
  readonly heldBotIds: ReadonlySet<string>;
  /** Asks again now: after a decision. Never announced. */
  readonly refresh: () => void;
}

const WaitingDecisionsContext = createContext<WaitingDecisionsValue | undefined>(undefined);

/** The bots of each kind, one per action that waits. */
interface Waiting {
  readonly proposals: readonly string[];
  readonly held: readonly string[];
}

const NOTHING: Waiting = { proposals: [], held: [] };
const NONE: ReadonlySet<string> = new Set<string>();

/**
 * What waits for a decision (docs/design/data-pages.md, rule 27): read when a page loads - on every navigation, and on `refresh()` - and
 * never announced live, because what arrives while a page is open does not appear (the design leaves that on purpose). Only a signed-in
 * account with a verified address asks: the routes are closed to the rest, and a question that is sure to be refused would be asked on every
 * navigation. The two lists are one answer: when either cannot be read nothing is shown, since a smaller number would be a false one. The
 * last request wins, an error is silent (the next navigation asks again), and it lives below the sign-in, so a change of person rebuilds it
 * and nothing of the last one stays (iron rule S9).
 */
export const WaitingDecisionsProvider = ({ children }: { readonly children: ReactNode }) => {
  const { user, loading } = useAuth();
  const proposals = useProposalsClient();
  const heldOrders = useHeldOrdersClient();
  const location = useLocation();
  const asks = !loading && user !== null && user.emailVerified;
  const [waiting, setWaiting] = useState<Waiting>(NOTHING);
  // The number of the latest request: an answer with an older one is dropped.
  const latest = useRef(0);

  const load = useCallback(() => {
    latest.current += 1;
    const mine = latest.current;
    if (!asks) return;
    Promise.all([proposals.listWaiting(), heldOrders.list()])
      .then(([offered, held]) => {
        if (latest.current !== mine) return;
        setWaiting({
          proposals: offered.map((proposal) => proposal.connectionId),
          held: held.map((order) => order.connectionId),
        });
      })
      .catch(() => {
        if (latest.current === mine) setWaiting(NOTHING);
      });
  }, [asks, proposals, heldOrders]);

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

  const value = useMemo<WaitingDecisionsValue>(() => {
    const shown = asks ? waiting : NOTHING;
    return {
      count: shown.proposals.length + shown.held.length,
      proposalCount: shown.proposals.length,
      heldCount: shown.held.length,
      proposalBotIds: asks ? new Set(shown.proposals) : NONE,
      heldBotIds: asks ? new Set(shown.held) : NONE,
      refresh: load,
    };
  }, [asks, waiting, load]);

  return (
    <WaitingDecisionsContext.Provider value={value}>{children}</WaitingDecisionsContext.Provider>
  );
};

/** What waits for the person; only inside its provider. */
export const useWaitingDecisions = (): WaitingDecisionsValue => {
  const context = useContext(WaitingDecisionsContext);
  if (context === undefined) {
    throw new Error('useWaitingDecisions must be used within a WaitingDecisionsProvider');
  }
  return context;
};
