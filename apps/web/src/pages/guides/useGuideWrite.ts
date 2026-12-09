import { useEffect, useRef, useState } from 'react';
import type { ExchangeId, GuideStep } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { ApiError } from '../../api/http.js';
import { describeError } from '../../api/messages.js';
import { useAuth } from '../../contexts/AuthContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';

/**
 * The one door through which the editor writes to the guide, and the baseline the editor works against. `saved` is the guide as the last
 * answer of the server left it (it starts as the guide the editor was opened with, and every answer replaces it); every write is built
 * from that baseline and sent with its version, so a step save, a move and a deletion each change exactly what they mean to and a stale
 * copy can never overwrite what someone else saved (a `409 GUIDE_VERSION_CONFLICT` says so and offers the current guide).
 *
 * One write at a time: a second press while one is in flight is dropped, not queued, because it would carry the version the first is
 * about to replace. A `401` asks who is signed in (iron rule S9), so a session that ended takes the draft with it. `mounted` is false
 * once the page is gone: a write that was in flight when the person left must not pull them back out of where they went.
 */
export const useGuideWrite = (exchange: ExchangeId, initial: Guide) => {
  const client = useBotsClient();
  const { refreshUser } = useAuth();
  const [saved, setSaved] = useState<Guide>(initial);
  const [writing, setWriting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const baseline = useRef<Guide>(initial);
  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /**
   * A 401 on the editor's own calls: the session may have ended, which no other call of this page would find out. Asking who is signed in
   * lets the app forget a person whose sign-in is over, and the draft goes with them.
   */
  const askIfSessionEnded = (failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) void refreshUser();
  };

  /**
   * Writes the guide that `build` makes from the saved steps, and returns what the server saved, or `null` when nothing was written (a
   * write is already in flight, or it failed: the error and the conflict are then shown by the editor).
   */
  const write = async (
    build: (current: readonly GuideStep[]) => readonly GuideStep[],
  ): Promise<Guide | null> => {
    if (inFlight.current) return null;
    inFlight.current = true;
    setError(null);
    setConflict(false);
    setWriting(true);
    try {
      const answer = await client.admin.saveGuide(exchange, {
        expectedVersion: baseline.current.version,
        steps: [...build(baseline.current.steps)],
      });
      baseline.current = answer;
      if (mounted.current) setSaved(answer);
      return answer;
    } catch (failure) {
      if (mounted.current) {
        setConflict(failure instanceof ApiError && failure.code === 'GUIDE_VERSION_CONFLICT');
        setError(describeError(failure));
      }
      askIfSessionEnded(failure);
      return null;
    } finally {
      inFlight.current = false;
      if (mounted.current) setWriting(false);
    }
  };

  return { saved, writing, error, setError, conflict, write, mounted, askIfSessionEnded };
};
