import { useEffect, useState } from 'react';
import type { BotNumbers } from '@app/shared';
import { ApiError } from '../../../api/http.js';
import { useBotNumbersClient } from '../../../contexts/BotNumbersClientContext.js';

/**
 * Where the numbers of a bot are: still on the way, there, closed because the documents in force are not accepted (the API answers
 * `LEGAL_CONSENT_REQUIRED`, and the page says so in its own words), or not read - whatever the failure was, which the card of the error turns
 * into words by its code.
 */
export type BotNumbersLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly numbers: BotNumbers }
  | { readonly status: 'needs-documents' }
  | { readonly status: 'failed'; readonly error: unknown };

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
        if (cancelled) return;
        if (error instanceof ApiError && error.code === 'LEGAL_CONSENT_REQUIRED') {
          setLoad({ status: 'needs-documents' });
          return;
        }
        setLoad({ status: 'failed', error });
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
