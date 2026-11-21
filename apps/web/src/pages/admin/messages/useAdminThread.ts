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

const NOTHING: Readonly<Record<string, Settled>> = {};

const isNotFound = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.code === 'NOT_FOUND');

/**
 * One message with its conversation, for the reader beside the list and for the page of one message on a phone. Opening it is a look that the
 * API records in the security log before it answers (`admin.message_view`), so it is asked **once for each message of a list**: neither a
 * re-render nor the window crossing 900 px asks again, and what was read stays until "try again" or a reload is asked for. A list that is
 * loaded again is a new `scope`, and what was read for the old one is gone: a message marked handled, or one the person wrote into since, is
 * read afresh when it is opened from the new list (and that is a new look). An answer is kept under its own id and its own scope, so a late
 * answer of a message the operator has left - or of a list that was replaced - is never shown. The reply that was stored is added to what is on
 * screen, the inbox's row says whose turn it is now, and the bar's number is asked again.
 */
export const useAdminThread = (
  id: string | null,
  onChange?: (id: string, patch: MessagePatch) => void,
  scope: unknown = null,
) => {
  const admin = useAdminMessagesClient();
  const { refresh } = useUnreadCount();
  const [store, setStore] = useState<{
    readonly scope: unknown;
    readonly loaded: Readonly<Record<string, Settled>>;
  }>({ scope, loaded: {} });
  // The scope on screen NOW, for an answer that arrives later to compare itself with.
  const scopeNow = useRef(scope);
  useEffect(() => {
    scopeNow.current = scope;
  });
  // The messages asked for in this scope: one look each, even when an effect runs twice (StrictMode) or the reader comes and goes.
  const asked = useRef<{ readonly scope: unknown; readonly ids: ReadonlySet<string> }>({
    scope,
    ids: new Set(),
  });

  const loaded = store.scope === scope ? store.loaded : NOTHING;

  /** Keeps an answer under its message, unless the list it was asked for has been replaced meanwhile. */
  const put = useCallback((threadId: string, settled: Settled, forScope: unknown) => {
    if (scopeNow.current !== forScope) return;
    setStore((now) => ({
      scope: forScope,
      loaded: { ...(now.scope === forScope ? now.loaded : {}), [threadId]: settled },
    }));
  }, []);

  const ask = useCallback(
    (threadId: string, forScope: unknown) => {
      admin.thread(threadId).then(
        (thread) => put(threadId, { status: 'ready', thread }, forScope),
        (error: unknown) =>
          put(
            threadId,
            isNotFound(error) ? { status: 'notFound' } : { status: 'error', error },
            forScope,
          ),
      );
    },
    [admin, put],
  );

  useEffect(() => {
    if (id === null) return;
    const seen = asked.current.scope === scope ? asked.current.ids : new Set<string>();
    if (seen.has(id)) return;
    asked.current = { scope, ids: new Set(seen).add(id) };
    ask(id, scope);
  }, [id, scope, ask]);

  const view: AdminThreadView = (id !== null ? loaded[id] : undefined) ?? { status: 'loading' };

  /** Changes what is on screen for one message, if it is there. */
  const change = useCallback((threadId: string, update: (thread: AdminThread) => AdminThread) => {
    setStore((now) => {
      const settled = now.scope === scopeNow.current ? now.loaded[threadId] : undefined;
      return settled?.status === 'ready'
        ? {
            scope: now.scope,
            loaded: {
              ...now.loaded,
              [threadId]: { status: 'ready', thread: update(settled.thread) },
            },
          }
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
   * Asks again for the conversation on screen, and nothing else, and says nothing meanwhile: for a message that was closed under a reply that
   * was being written, so the box and the note match what is true. What is on screen stays until the new answer is there.
   */
  const reload = useCallback(() => {
    if (id !== null) ask(id, scope);
  }, [id, scope, ask]);

  /** Tries again after the load failed: the reader shows the loading state until the answer comes. */
  const retry = useCallback(() => {
    if (id === null) return;
    setStore((now) => ({
      scope: now.scope,
      loaded: Object.fromEntries(Object.entries(now.loaded).filter(([key]) => key !== id)),
    }));
    ask(id, scope);
  }, [id, scope, ask]);

  return { view, replied, markedHandled, reload, retry };
};
