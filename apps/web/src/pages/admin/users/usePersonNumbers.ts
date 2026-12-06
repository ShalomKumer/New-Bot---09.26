import { useCallback, useEffect, useRef, useState } from 'react';
import type { PersonNumbers } from '@app/shared';
import { ApiError } from '../../../api/http.js';
import { ADMIN_USER_NOT_FOUND_MESSAGE, describeError } from '../../../api/messages.js';
import { useAdminBotNumbersClient } from '../../../contexts/AdminBotNumbersClientContext.js';

/** Where the operator's look at one person's numbers stands: not asked for yet, on the way, there, or refused in words. */
export type PersonNumbersLoad =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly numbers: PersonNumbers }
  | { readonly status: 'failed'; readonly message: string };

/**
 * The numbers of one person's bots for the operator, read ONLY when `show` is called - the press of the button. Every read is recorded in the
 * security log by the API before it answers, so nothing asks on its own: not when the page opens, not when the person changes. An answer
 * for an earlier press, or for another person, is dropped. Failures are words chosen by their code, never the server's text.
 */
export const usePersonNumbers = (userId: string) => {
  const client = useAdminBotNumbersClient();
  const [stored, setStored] = useState<{
    readonly userId: string;
    readonly load: PersonNumbersLoad;
    /** The operator has already had an answer for this person (a number or a refusal), so the button now reloads. */
    readonly answered: boolean;
  } | null>(null);
  const latestRequest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // What was loaded for another person is not shown for this one.
  const current = stored !== null && stored.userId === userId ? stored : null;
  const load: PersonNumbersLoad = current?.load ?? { status: 'idle' };
  const answered = current?.answered ?? false;

  /** Asks for the numbers of this person, and again when it is pressed again. */
  const show = useCallback(() => {
    const mine = ++latestRequest.current;
    const settle = (next: PersonNumbersLoad) => {
      if (mounted.current && latestRequest.current === mine) {
        setStored({ userId, load: next, answered: true });
      }
    };
    setStored((before) => ({
      userId,
      load: { status: 'loading' },
      answered: before !== null && before.userId === userId && before.answered,
    }));
    client
      .ofPerson(userId)
      .then((numbers) => {
        settle({ status: 'ready', numbers });
      })
      .catch((error: unknown) => {
        settle({
          status: 'failed',
          message:
            error instanceof ApiError && error.status === 404
              ? ADMIN_USER_NOT_FOUND_MESSAGE
              : describeError(error),
        });
      });
  }, [client, userId]);

  return { load, answered, show };
};
