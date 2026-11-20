import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import type { AdminBot } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useAdminAccess } from '../../hooks/useAdminAccess.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';
import type { Strategy } from './useStrategiesPage.js';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'not-found' }
  | { readonly status: 'error'; readonly error: unknown }
  | { readonly status: 'ready'; readonly strategy: Strategy };

/** Whether a strategy came with the operator's fields (only an operator's answer carries its key). */
export const isAdminBot = (strategy: Strategy): strategy is AdminBot => 'key' in strategy;

/**
 * What the page of one strategy needs: the strategy (an operator also gets drafts and switched-off ones, which the catalog hides),
 * what became of the load, a retry, and a way for the operator's panel to hand back the server's answer after a change.
 */
export const useStrategyPage = () => {
  const { id } = useParams<{ id: string }>();
  const client = useBotsClient();
  const { loading: authLoading } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { isAdmin, needsTwoFactor } = useAdminAccess();

  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (id === undefined || authLoading) return;
    let cancelled = false;

    const request: Promise<Strategy> = isAdmin ? client.admin.getBot(id) : client.getBot(id);
    request
      .then((strategy) => {
        if (!cancelled) setLoad({ status: 'ready', strategy });
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        if (error instanceof ApiError && error.status === 404) {
          setLoad({ status: 'not-found' });
          return;
        }
        setLoad({ status: 'error', error });
      });

    return () => {
      cancelled = true;
    };
  }, [id, client, isAdmin, authLoading, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  /** The panel changed the strategy on the server: show what the server says. */
  const replace = (strategy: Strategy) => setLoad({ status: 'ready', strategy });

  return { id, load, retry, replace, isAdmin, needsTwoFactor };
};
