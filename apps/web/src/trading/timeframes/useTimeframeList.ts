import { useCallback, useEffect, useState } from 'react';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

export type TimeframeListLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: unknown }
  | { readonly status: 'ready'; readonly list: readonly string[] };

/**
 * The list of time frames the select offers, from the server (docs/design/trading.md, round 4): what became of the load, a retry, and
 * the save that replaces the whole list and gives back what the server stored (longest first). One list for the whole site, so every
 * select asks for it again when it appears; nothing is kept between pages.
 */
export const useTimeframeList = () => {
  const client = useBotsClient();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const [load, setLoad] = useState<TimeframeListLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    client.admin
      .getTimeframes()
      .then((answer) => {
        if (!cancelled) setLoad({ status: 'ready', list: answer.timeframes });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoad({ status: 'error', error });
      });

    return () => {
      cancelled = true;
    };
  }, [client, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = useCallback(() => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);

  /** Saves the draft; what the server stored is what the select offers from now on. A refusal is thrown to the editor. */
  const save = useCallback(
    async (timeframes: readonly string[]): Promise<readonly string[]> => {
      const saved = await client.admin.saveTimeframes(timeframes);
      setLoad({ status: 'ready', list: saved.timeframes });
      return saved.timeframes;
    },
    [client],
  );

  return { load, retry, save, redirectOnUnverified };
};
