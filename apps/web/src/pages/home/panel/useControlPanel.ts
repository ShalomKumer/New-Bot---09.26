import { useEffect, useState } from 'react';
import type { Connection } from '../../../api/botsClient.js';
import { useBotsClient } from '../../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';

/** Where the load of the person's bots stands. The error is kept as it came: the words are chosen from its code where it is shown. */
export type BotsLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: unknown }
  | { readonly status: 'ready'; readonly connections: readonly Connection[] };

/**
 * The data of the control panel: the person's own bots, asked for once when the page arrives and again on a retry. It only reads
 * (listing bots stays open while documents wait, so this works then too). An answer that says the address is not verified sends the
 * person to verify instead of showing an error for something the page should never have let them attempt.
 */
export const useControlPanel = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [load, setLoad] = useState<BotsLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    client
      .listConnections()
      .then((connections) => {
        if (!cancelled) setLoad({ status: 'ready', connections });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({ status: 'failed', error });
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified, attempt]);

  /** Asks again: the answer that came late for the earlier try is dropped (`cancelled`). */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  return { load, retry };
};
