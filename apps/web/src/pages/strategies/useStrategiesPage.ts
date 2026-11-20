import { useEffect, useState } from 'react';
import type { AdminBot, CatalogBot } from '../../api/botsClient.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useAdminAccess } from '../../hooks/useAdminAccess.js';
import { useRedirectOnEmailNotVerified } from '../../hooks/useRedirectOnEmailNotVerified.js';

/** A strategy as the list gets it: an operator's answer also carries the operator's fields. */
export type Strategy = CatalogBot | AdminBot;

/**
 * What the list of strategies needs: the strategies (an operator also gets drafts and switched-off ones, which the catalog hides), a
 * failure that the page can say by its code, and a retry. The list waits for the sign-in to settle, so the operator is not asked
 * for the catalog first.
 */
export const useStrategiesPage = () => {
  const client = useBotsClient();
  const { loading: authLoading } = useAuth();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const { isAdmin, needsTwoFactor } = useAdminAccess();

  const [strategies, setStrategies] = useState<readonly Strategy[] | null>(null);
  const [failure, setFailure] = useState<{ readonly error: unknown } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;

    const request: Promise<readonly Strategy[]> = isAdmin
      ? client.admin.listBots()
      : client.listBots();
    request
      .then((list) => {
        if (cancelled) return;
        setFailure(null);
        setStrategies(list);
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setFailure({ error });
      });

    return () => {
      cancelled = true;
    };
  }, [client, isAdmin, authLoading, redirectOnUnverified, attempt]);

  /** Loads again, from the loading state. */
  const retry = () => {
    setFailure(null);
    setStrategies(null);
    setAttempt((count) => count + 1);
  };

  return { strategies, failure, retry, isAdmin, needsTwoFactor };
};
