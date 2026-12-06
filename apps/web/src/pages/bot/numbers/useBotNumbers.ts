import { useEffect, useState } from 'react';
import type { BotNumbers } from '@app/shared';
import { useBotNumbersClient } from '../../../contexts/BotNumbersClientContext.js';
import { failureOf, type NumbersLoad } from '../../../lib/bot-numbers/numbersLoad.js';

/** Where the numbers of one bot are (the states every page of numbers shares). */
export type BotNumbersLoad = NumbersLoad<BotNumbers>;

/**
 * The numbers of one bot, read once when the page of the bot arrives and again on a retry. They are asked for apart from the rest of the
 * page, so that numbers that cannot be read never keep a decision that waits from showing (the page must never hide one), and a bot's page
 * never waits for the walk of its orders.
 */
export const useBotNumbers = (connectionId: string) => {
  const client = useBotNumbersClient();
  const [load, setLoad] = useState<BotNumbersLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;

    client
      .forBot(connectionId)
      .then((numbers) => {
        if (!cancelled) setLoad({ status: 'ready', numbers });
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoad(failureOf(error));
      });

    return () => {
      cancelled = true;
    };
  }, [client, connectionId, attempt]);

  /** Reads them again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  return { load, retry };
};
