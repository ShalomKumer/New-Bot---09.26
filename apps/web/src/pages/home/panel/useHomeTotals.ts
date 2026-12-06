import { useEffect, useState } from 'react';
import type { HomeTotals } from '@app/shared';
import { useBotNumbersClient } from '../../../contexts/BotNumbersClientContext.js';
import { failureOf, type NumbersLoad } from '../../../lib/bot-numbers/numbersLoad.js';

/** Where the totals of the person's bots are (the states every page of numbers shares). */
export type HomeTotalsLoad = NumbersLoad<HomeTotals>;

/**
 * The totals of all of a person's bots, one block per network, read once when the money row arrives and again on a retry. The row is mounted
 * only for a person who has bots and has accepted the documents, so a person with none never asks. Asked for apart from the bots themselves:
 * a list of bots that is there never waits for the walk of their orders.
 */
export const useHomeTotals = () => {
  const client = useBotNumbersClient();
  const [load, setLoad] = useState<HomeTotalsLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    client
      .forPerson()
      .then(({ totals }) => {
        if (!cancelled) setLoad({ status: 'ready', numbers: totals });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoad(failureOf(error));
      });

    return () => {
      cancelled = true;
    };
  }, [client, attempt]);

  /** Reads them again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  return { load, retry };
};
