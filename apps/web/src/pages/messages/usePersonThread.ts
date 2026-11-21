import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/http.js';
import type { PersonReply, PersonThread, PersonThreadRow } from '../../api/threadsClient.js';
import { useThreadsClient } from '../../contexts/ThreadsClientContext.js';
import { useUnreadCount } from '../../contexts/UnreadCountContext.js';

/** What the reader shows of the conversation it was asked for: it is on its way, it is there, it is not there, or it could not be read. */
export type ThreadView =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly thread: PersonThread }
  | { readonly status: 'notFound' }
  | { readonly status: 'error'; readonly error: unknown };

type Settled = Exclude<ThreadView, { readonly status: 'loading' }>;

/** What a conversation's change means for its row in the list. */
export type RowPatch = Partial<
  Pick<PersonThreadRow, 'state' | 'lastBy' | 'last' | 'lastAt' | 'newToPerson'>
>;

/** Another person's conversation, one that was deleted and a malformed id are the same answer, so they are the same page. */
const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND');

/**
 * One of the person's conversations, for the reader and for the page of one conversation. It is asked once for each id (an answer for an
 * earlier id is never shown) and read to the end: once it is on screen with an answer the person has not seen, "read" is sent with the
 * time of the last message **that answer holds**, never with the clock, and then the row is flipped at once and the bar's number is asked
 * again. A reply that was stored is added to what is on screen, and a closed conversation it wrote into is open (the API reopens it).
 */
export const usePersonThread = (
  id: string | null,
  onRowChange?: (id: string, patch: RowPatch) => void,
) => {
  const threads = useThreadsClient();
  const { refresh } = useUnreadCount();
  const [loaded, setLoaded] = useState<{ readonly id: string; readonly view: Settled } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);
  // The "read" that was already sent for this conversation at this time, so a re-render cannot send it again.
  const marked = useRef<string | null>(null);

  useEffect(() => {
    if (id === null) return undefined;
    let cancelled = false;
    threads.thread(id).then(
      (thread) => {
        if (!cancelled) setLoaded({ id, view: { status: 'ready', thread } });
      },
      (error: unknown) => {
        if (cancelled) return;
        setLoaded({
          id,
          view: isNotFound(error) ? { status: 'notFound' } : { status: 'error', error },
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [id, threads, attempt]);

  const view: ThreadView = id !== null && loaded?.id === id ? loaded.view : { status: 'loading' };

  const unread = view.status === 'ready' && view.thread.newToPerson ? view.thread : null;
  const unreadId = unread?.id ?? null;
  const unreadLastAt = unread?.lastAt ?? null;
  useEffect(() => {
    if (unreadId === null || unreadLastAt === null) return;
    const key = `${unreadId}|${unreadLastAt}`;
    if (marked.current === key) return;
    marked.current = key;
    threads.markRead(unreadId, unreadLastAt).then(
      () => {
        // Only the conversation that was read changes: one the person has moved on from keeps whatever is on screen now.
        setLoaded((now) =>
          now !== null && now.id === unreadId && now.view.status === 'ready'
            ? {
                id: unreadId,
                view: {
                  status: 'ready',
                  thread: { ...now.view.thread, newToPerson: false },
                },
              }
            : now,
        );
        onRowChange?.(unreadId, { newToPerson: false });
        refresh();
      },
      () => undefined,
    );
  }, [unreadId, unreadLastAt, threads, refresh, onRowChange]);

  /** The person's line was stored: it is the last one now, and the conversation is open. */
  const replied = useCallback(
    (threadId: string, reply: PersonReply) => {
      setLoaded((now) =>
        now !== null && now.id === threadId && now.view.status === 'ready'
          ? {
              id: threadId,
              view: {
                status: 'ready',
                thread: {
                  ...now.view.thread,
                  state: reply.state,
                  newToPerson: false,
                  lastAt: reply.message.at,
                  messages: [...now.view.thread.messages, reply.message],
                },
              },
            }
          : now,
      );
      onRowChange?.(threadId, {
        state: reply.state,
        lastBy: 'person',
        last: reply.message.text,
        lastAt: reply.message.at,
        newToPerson: false,
      });
      refresh();
    },
    [onRowChange, refresh],
  );

  /** Tries again after the load failed: the reader shows the loading state until the answer comes. */
  const retry = useCallback(() => {
    setLoaded(null);
    setAttempt((count) => count + 1);
  }, []);

  return { view, replied, retry };
};
