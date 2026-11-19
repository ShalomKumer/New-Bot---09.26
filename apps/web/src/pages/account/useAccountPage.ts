import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AccountSummary } from '../../api/authClient.js';
import { type AccountTabId, DEFAULT_ACCOUNT_TAB, tabFromSearch } from '../../account/tabs.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

/** What the account page needs to draw itself: the summary (or why there is none yet) and the tab on show. */
export interface AccountPageState {
  /** Null until the summary has loaded. */
  readonly summary: AccountSummary | null;
  /** Whatever the load threw, for the page that says why (its words are chosen by the error's code); null when nothing failed. */
  readonly loadError: unknown;
  readonly failed: boolean;
  /** Asks for the summary again. */
  readonly retry: () => void;
  readonly tab: AccountTabId;
  readonly selectTab: (tab: AccountTabId) => void;
}

/**
 * The state of the account page: the summary of the account, loaded once when the page opens and again on a retry, and the tab on show,
 * which lives in the address (`?tab=`) so that another page can send a person to it. Choosing a tab replaces the entry of the history,
 * never adds one: the tabs are one page, and Back leaves it.
 */
export const useAccountPage = (): AccountPageState => {
  const { account } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [params, setParams] = useSearchParams();

  // The context hands out new functions whenever the user changes (a rename does): the load must
  // not run again because of that, only on the first render and on "try again".
  const load = useRef(account);
  useEffect(() => {
    load.current = account;
  });

  const [summary, setSummary] = useState<AccountSummary | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load
      .current()
      .then((loaded) => {
        if (cancelled) return;
        setSummary(loaded);
        setFailed(false);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoadError(error);
        setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, redirectOnUnverified]);

  const tab = tabFromSearch(params.get('tab'));

  return {
    summary,
    loadError,
    failed,
    retry: () => {
      setFailed(false);
      setLoadError(null);
      setAttempt((current) => current + 1);
    },
    tab,
    selectTab: (next) => {
      setParams(next === DEFAULT_ACCOUNT_TAB ? {} : { tab: next }, { replace: true });
    },
  };
};
