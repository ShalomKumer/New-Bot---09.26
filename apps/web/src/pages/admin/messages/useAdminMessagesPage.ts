import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import type { AdminMessage } from '../../../api/adminMessagesClient.js';
import { describeError } from '../../../api/messages.js';
import { useAdminMessagesClient } from '../../../contexts/AdminMessagesClientContext.js';
import { useAnnounce } from '../../../contexts/AnnouncerContext.js';
import { useUnreadCount } from '../../../contexts/UnreadCountContext.js';
import { focusPageHeading } from '../../../lib/focusPageHeading.js';
import { useRedirectOnEmailNotVerified } from '../../../hooks/useRedirectOnEmailNotVerified.js';
import { INBOX_READER_ID } from './messageDisplay.js';
import { stateOf, queryOf, type Search } from './messageSearch.js';
import type { MessagePatch } from './useAdminThread.js';

interface Loaded {
  /** The search these messages answer; an answer for an older search is never shown. */
  readonly search: Search;
  readonly messages: readonly AdminMessage[];
  readonly nextCursor: string | null;
  readonly error: string | null;
}
/** Whether the focus is where the press was - in the message, its row, its card or the reader - or nowhere (the press took it away). */
const focusIsHere = (id: string): boolean => {
  const active = document.activeElement;
  if (active === null || active === document.body) return true;
  return [document.getElementById(`message-${id}`), document.getElementById(INBOX_READER_ID)].some(
    (element) => element?.contains(active) === true,
  );
};

interface More {
  readonly search: Search;
  readonly busy: boolean;
  readonly error: string | null;
}

/**
 * The inbox's state: the filter in the address, the first page of messages, loading more and
 * marking one handled, each answer kept to the search it belongs to.
 */
export const useAdminMessagesPage = () => {
  const client = useAdminMessagesClient();
  const announce = useAnnounce();
  const { refresh } = useUnreadCount();
  const redirectOnUnverified = useRedirectOnEmailNotVerified();
  const location = useLocation();

  const search = useMemo<Search>(
    () => ({ state: stateOf(location.search) }),
    // A new object for every navigation (the key), even to the same address: asking again looks again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [location.key, location.search],
  );

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [more, setMore] = useState<More | null>(null);
  const [handling, setHandling] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ readonly id: string; readonly text: string } | null>(
    null,
  );
  // The message that takes the focus after a re-render (the next one after a message left the list, or the
  // first of a page just added); `null` means the heading, for a list that is now empty.
  const focusAfter = useRef<{ readonly id: string | null } | null>(null);
  // The search on screen NOW, for an answer that arrives later to compare itself with: a stale one changes
  // nothing - not the list, not the busy button, not what is said to a screen reader.
  const latestSearch = useRef(search);
  useEffect(() => {
    latestSearch.current = search;
  });
  // The messages on screen NOW: a press is answered later, and the list may have grown or the person may have moved on by then.
  const latestMessages = useRef<readonly AdminMessage[]>([]);

  useEffect(() => {
    let cancelled = false;
    client
      .listMessages(queryOf(search))
      .then((page) => {
        if (cancelled) return;
        setLoaded({ search, messages: page.messages, nextCursor: page.nextCursor, error: null });
        announce(
          page.messages.length === 0
            ? 'אין פניות'
            : `נמצאו ${String(page.messages.length)} פניות${page.nextCursor === null ? '' : ', ויש עוד'}`,
        );
      })
      .catch((error: unknown) => {
        if (cancelled || redirectOnUnverified(error)) return;
        setLoaded({ search, messages: [], nextCursor: null, error: describeError(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, search, announce, redirectOnUnverified]);

  useEffect(() => {
    const target = focusAfter.current;
    if (target === null) return;
    focusAfter.current = null;
    if (target.id === null) focusPageHeading();
    else document.getElementById(`message-${target.id}`)?.focus();
  });

  // An answer for a search that is no longer the one on screen is not shown (the spinner is).
  const current = loaded !== null && loaded.search === search ? loaded : null;
  useEffect(() => {
    latestMessages.current = current?.messages ?? [];
  });
  const moreNow = more !== null && more.search === search ? more : null;
  const loadingMore = moreNow?.busy === true;
  const moreError = moreNow?.error ?? null;

  const loadMore = async () => {
    if (current === null || current.nextCursor === null || loadingMore) return;
    const asked = current.search;
    setMore({ search: asked, busy: true, error: null });
    try {
      const page = await client.listMessages(queryOf(asked, current.nextCursor));
      if (latestSearch.current !== asked) return;
      setLoaded((now) =>
        now !== null && now.search === asked
          ? { ...now, messages: [...now.messages, ...page.messages], nextCursor: page.nextCursor }
          : now,
      );
      setMore({ search: asked, busy: false, error: null });
      focusAfter.current = page.messages[0] === undefined ? null : { id: page.messages[0].id };
      announce(`נטענו עוד ${String(page.messages.length)} פניות`);
    } catch (error: unknown) {
      if (latestSearch.current !== asked) return;
      setMore({
        search: asked,
        busy: false,
        error: redirectOnUnverified(error) ? null : describeError(error),
      });
    }
  };

  /**
   * Marks a message handled. `onMoved` is told which message took its place (or the one before it), so the page can choose it.
   */
  const markHandled = async (id: string, onMoved?: (nextId: string | null) => void) => {
    if (current === null || handling !== null) return;
    const asked = current.search;
    setHandling(id);
    setRowError(null);
    try {
      await client.markHandled(id);
      // Nobody waits for the support in it any more: the bar's number is asked again, whatever page the operator is on by now.
      refresh();
      if (latestSearch.current !== asked) return;
      // The focus goes to the message that took its place, or the one before it, or the heading - in the list as it is now, and only
      // if it was still in the handled message (or nowhere): a person who has gone on to another message is not pulled back.
      const list = latestMessages.current;
      const index = list.findIndex((message) => message.id === id);
      if (index !== -1 && focusIsHere(id)) {
        const rest = list.filter((message) => message.id !== id);
        const nextId = (rest[index] ?? rest[index - 1])?.id ?? null;
        focusAfter.current = { id: nextId };
        onMoved?.(nextId);
      }
      setLoaded((now) =>
        now !== null && now.search === asked
          ? { ...now, messages: now.messages.filter((message) => message.id !== id) }
          : now,
      );
      announce('הפנייה סומנה כטופלה');
    } catch (error: unknown) {
      if (latestSearch.current !== asked) return;
      if (!redirectOnUnverified(error)) setRowError({ id, text: describeError(error) });
    } finally {
      setHandling((now) => (now === id ? null : now));
    }
  };

  /** A change in the conversation that is open reaches its row, so the list never says what the reader no longer does. */
  const patchMessage = useCallback((id: string, patch: MessagePatch) => {
    setLoaded((now) =>
      now === null
        ? now
        : {
            ...now,
            messages: now.messages.map((message) =>
              message.id === id ? { ...message, ...patch } : message,
            ),
          },
    );
  }, []);

  const showing = search.state;

  return {
    handling,
    rowError,
    current,
    loadingMore,
    moreError,
    loadMore,
    markHandled,
    patchMessage,
    showing,
  };
};
