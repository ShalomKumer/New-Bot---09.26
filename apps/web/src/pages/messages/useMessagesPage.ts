import { useCallback, useEffect, useRef, useState } from 'react';
import type { PersonThreadRow } from '../../api/threadsClient.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useThreadsClient } from '../../contexts/ThreadsClientContext.js';
import { useListSelection } from '../../hooks/useListSelection.js';
import { useWideScreen } from '../../hooks/useWideScreen.js';
import { topicTitle } from './threadDisplay.js';
import { usePersonThread, type RowPatch } from './usePersonThread.js';

type ListState =
  | {
      readonly status: 'ready';
      readonly rows: readonly PersonThreadRow[];
      readonly nextCursor: string | null;
    }
  | { readonly status: 'error'; readonly error: unknown };

/**
 * The state of "הפניות שלי": the person's conversations, newest message first, fifty at a time (never a silent end: "load more" is there
 * while the API has a cursor), the one that is chosen - the first, until the person chooses - and, on a wide screen, that conversation in
 * the reader beside the list. A phone shows the list alone: its rows are links to the page of one conversation, so nothing is opened (or
 * marked read) that the person did not open. On a wide screen the first row is shown at once, so it counts as read: it is on the screen.
 */
export const useMessagesPage = () => {
  const threads = useThreadsClient();
  const announce = useAnnounce();
  const wide = useWideScreen();
  const [list, setList] = useState<ListState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState<{ readonly busy: boolean; readonly error: unknown }>({
    busy: false,
    error: null,
  });
  // The row that takes the focus after a page was added to the list.
  const focusAfter = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    threads.listThreads({}).then(
      (page) => {
        if (!cancelled) {
          setList({ status: 'ready', rows: page.threads, nextCursor: page.nextCursor });
        }
      },
      (error: unknown) => {
        if (!cancelled) setList({ status: 'error', error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [threads, attempt]);

  const rows = list?.status === 'ready' ? list.rows : [];
  const nextCursor = list?.status === 'ready' ? list.nextCursor : null;
  const { selectedId, select } = useListSelection(rows.map((row) => row.id));

  /** A change in a conversation that is on screen reaches its row, so the list never says what the reader no longer does. */
  const patchRow = useCallback((id: string, patch: RowPatch) => {
    setList((now) =>
      now?.status === 'ready'
        ? { ...now, rows: now.rows.map((row) => (row.id === id ? { ...row, ...patch } : row)) }
        : now,
    );
  }, []);

  const reader = usePersonThread(wide ? selectedId : null, patchRow);

  useEffect(() => {
    const id = focusAfter.current;
    if (id === null) return;
    focusAfter.current = null;
    document.getElementById(`thread-${id}`)?.focus();
  });

  const pick = (row: PersonThreadRow) => {
    select(row.id);
    announce(`הפנייה נפתחה: ${topicTitle(row.topic)}`);
  };

  const loadMore = async () => {
    if (list?.status !== 'ready' || list.nextCursor === null || more.busy) return;
    const cursor = list.nextCursor;
    setMore({ busy: true, error: null });
    try {
      const page = await threads.listThreads({ cursor });
      setList((now) =>
        now?.status === 'ready'
          ? { status: 'ready', rows: [...now.rows, ...page.threads], nextCursor: page.nextCursor }
          : now,
      );
      focusAfter.current = page.threads[0]?.id ?? null;
      setMore({ busy: false, error: null });
      announce(`נטענו עוד ${String(page.threads.length)} פניות`);
    } catch (error: unknown) {
      setMore({ busy: false, error });
    }
  };

  const retry = () => {
    setList(null);
    setAttempt((count) => count + 1);
  };

  return { wide, list, rows, nextCursor, selectedId, pick, more, loadMore, retry, reader };
};
