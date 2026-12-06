import { useEffect, useState } from 'react';
import { useBotsClient } from '../../contexts/BotsClientContext.js';

/** Whether the person already has a bot on a strategy: not known yet, none, or one (its id is the bot's own page). */
export type RunningBot =
  | { readonly status: 'loading' }
  | { readonly status: 'none' }
  | { readonly status: 'running'; readonly connectionId: string };

/**
 * The person's bot on one strategy, if there is one - a person runs a strategy once. It fails OPEN: a list that cannot be read is "none", so the
 * button to start is still there, and the start path itself refuses a second bot on the same strategy (it asks the same list). Key the page
 * by the strategy, so one strategy's answer is never read for another.
 */
export const useRunningBot = (strategyId: string): RunningBot => {
  const client = useBotsClient();
  const [running, setRunning] = useState<RunningBot>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    client
      .listConnections()
      .then((connections) => {
        if (cancelled) return;
        const mine = connections.find((connection) => connection.botId === strategyId);
        setRunning(
          mine === undefined ? { status: 'none' } : { status: 'running', connectionId: mine.id },
        );
      })
      .catch(() => {
        if (!cancelled) setRunning({ status: 'none' });
      });
    return () => {
      cancelled = true;
    };
  }, [client, strategyId]);

  return running;
};
