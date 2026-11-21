import { useCallback, useEffect, useRef, useState } from 'react';
import type { AdminMessage, AdminThread, SupportReply } from '../../../api/adminMessagesClient.js';
import { ApiError } from '../../../api/http.js';
import { useAdminMessagesClient } from '../../../contexts/AdminMessagesClientContext.js';
import { useUnreadCount } from '../../../contexts/UnreadCountContext.js';

/** What the reader shows of the conversation it was asked for: on its way, there, not there, or unreadable. */
export type AdminThreadView =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly thread: AdminThread }
  | { readonly status: 'notFound' }
  | { readonly status: 'error'; readonly error: unknown };

type Settled = Exclude<AdminThreadView, { readonly status: 'loading' }>;

/** What a conversation's change means for its row in the inbox. */
export type MessagePatch = Partial<
  Pick<AdminMessage, 'state' | 'handledAt' | 'lastAt' | 'lastReplyBy'>
>;

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND');

/**
 * One message with its conversation, for the reader beside the list and for the page of one message on a phone. Opening it is a look that the
 * API records in the security log before it answers (`admin.message_view`), so it is asked **once for each message**: neither a re-render
 * nor the window crossing 900 px asks again, and what was read stays until "try again" or a reload is asked for. An answer is kept under its
 * own id, so a late answer of a message the operator has left can never be shown for another one. The reply that was stored is added to
 * what is on screen, the inbox's row says whose turn it is now, and the bar's number is asked again.
 */
export const useAdminThread = (
  id: string | null,
  onChange?: (id: string, patch: MessagePatch) => void,
) => {
  const admin = useAdminMessagesClient();
  const { refresh } = useUnreadCount();
  const [loaded, setLoaded] = useState<Readonly<Record<string, Settled>>>({});
  const [attempt, setAttempt] = useState(0);
  // The messages asked for, with the attempt: one look each, even when an effect runs twice (StrictMode) or the reader comes and goes.
  const asked = useRef<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (id === null) return;
    const key = `${id}|${String(attempt)}`;
    if (asked.current.has(key)) return;
    asked.current = new Set(asked.current).add(key);
    admin.thread(id).then(
      (thread) => setLoaded((now) => ({ ...now, [id]: { status: 'ready', thread } })),
      (error: unknown) =>
        setLoaded((now) => ({
          ...now,
          [id]: isNotFound(error) ? { status: 'notFound' } : { status: 'error', error },
        })),
    );
  }, [id, attempt, admin]);

  const view: AdminThreadView = (id !== null ? loaded[id] : undefined) ?? { status: 'loading' };

  /** Changes what is on screen for one message, if it is there. */
  const change = useCallback((threadId: string, update: (thread: AdminThread) => AdminThread) => {
    setLoaded((now) => {
      const settled = now[threadId];
      return settled?.status === 'ready'
        ? { ...now, [threadId]: { status: 'ready', thread: update(settled.thread) } }
        : now;
    });
  }, []);

  /** The support's reply was stored: it is the last line, and now it waits for the person. */
  const replied = useCallback(
    (threadId: string, reply: SupportReply) => {
      change(threadId, (thread) => ({
        ...thread,
        lastAt: reply.message.at,
        lastReplyBy: 'support',
        messages: [...thread.messages, reply.message],
      }));
      onChange?.(threadId, { lastReplyBy: 'support', lastAt: reply.message.at });
      refresh();
    },
    [change, onChange, refresh],
  );

  /** The message was marked handled: the conversation is closed, and nobody waits for the support in it any more. */
  const markedHandled = useCallback(
    (threadId: string, handledAt: string) => {
      change(threadId, (thread) => ({ ...thread, state: 'handled', handledAt }));
      onChange?.(threadId, { state: 'handled', handledAt });
      refresh();
    },
    [change, onChange, refresh],
  );

  /**
   * Asks again for the conversation, and says nothing meanwhile: for a message that was closed under a reply that was being written, so the
   * box and the note match what is true. What is on screen stays until the new answer is there.
   */
  const reload = useCallback(() => setAttempt((count) => count + 1), []);

  /** Tries again after the load failed: the reader shows the loading state until the answer comes. */
  const retry = useCallback(() => {
    if (id !== null) {
      setLoaded((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id)));
    }
    setAttempt((count) => count + 1);
  }, [id]);

  return { view, replied, markedHandled, reload, retry };
};
