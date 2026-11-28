import { useEffect, useState } from 'react';
import type { ExchangeOutageView } from '../api/exchangeStatusClient.js';
import { useAuth } from '../contexts/AuthContext.js';
import { useExchangeStatusClient } from '../contexts/ExchangeStatusClientContext.js';

const NONE: readonly ExchangeOutageView[] = [];

/**
 * The exchanges of the person's bots that are not working, read when the page arrives. It only explains, so a read that fails says nothing;
 * only an account with a verified address asks, since the route is closed to the rest. Nothing is kept past the page (iron rule S9).
 */
export const useOutages = (): readonly ExchangeOutageView[] => {
  const { user } = useAuth();
  const client = useExchangeStatusClient();
  const asks = user !== null && user.emailVerified;
  const [outages, setOutages] = useState<readonly ExchangeOutageView[]>(NONE);

  useEffect(() => {
    if (!asks) return;
    let cancelled = false;
    client
      .outages()
      .then((found) => {
        if (!cancelled) setOutages(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [asks, client]);

  return asks ? outages : NONE;
};
