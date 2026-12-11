import { useEffect, useState } from 'react';
import type { PersonNumbers } from '@app/shared';
import { useBotNumbersClient } from '../../../contexts/BotNumbersClientContext.js';
import { failureOf, type NumbersLoad } from '../../../lib/bot-numbers/numbersLoad.js';

/** Where the numbers of the person's bots are: the states every page of numbers shares, and `idle` while the page has no reason to ask. */
export type HomeNumbersLoad = NumbersLoad<PersonNumbers> | { readonly status: 'idle' };

/**
 * The numbers of all of a person's bots - each bot's own and the totals - read once when the page has a reason to ask, and again on a retry.
 * `enabled` is false for a person with no bot on the real exchange and for one whose documents are not accepted (the API closes the numbers
 * then), so those never ask. Asked for apart from the bots themselves: a list of bots that is there never waits for the walk of their orders.
 */
export const useHomeNumbers = (enabled: boolean) => {
  const client = useBotNumbersClient();
  const [load, setLoad] = useState<NumbersLoad<PersonNumbers>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;

    client
      .forPerson()
      .then((numbers) => {
        if (!cancelled) setLoad({ status: 'ready', numbers });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoad(failureOf(error));
      });

    return () => {
      cancelled = true;
    };
  }, [client, enabled, attempt]);

  /** Reads them again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  const shown: HomeNumbersLoad = enabled ? load : { status: 'idle' };
  return { load: shown, retry };
};
