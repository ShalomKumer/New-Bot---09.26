import { useCallback, useEffect, useRef, useState } from 'react';

/** What the second and later pages are doing: nothing, being asked for, or the last ask failed (the rows already shown stay). */
export type MoreState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: unknown };

/** One page of a list read by a cursor, as the hook wants it: the rows, the way to the next page and what only the first page carries. */
export interface CursorPage<Row, Head> {
  readonly rows: readonly Row[];
  /** The cursor of the next page, `null` on the last. */
  readonly nextCursor: string | null;
  /** What the FIRST page carries besides its rows (the counters of a list); the pages after it carry none and the hook ignores theirs. */
  readonly head: Head;
}

/** Where a list stands: on its way, not read, or read - the head of the first page, the rows so far and the way to more. */
export type PagesLoad<Row, Head> =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: unknown }
  | {
      readonly status: 'ready';
      readonly head: Head;
      readonly rows: readonly Row[];
      readonly nextCursor: string | null;
      readonly more: MoreState;
      /**
       * The first row of the page that ended the list, until the page has moved the focus to it: the button the person pressed leaves
       * with the last page, and focus must not be lost with it (iron rule A3).
       */
      readonly focusRowId: string | null;
    };

/**
 * A list read by a cursor, one page at a time: the first page when the list arrives and again on a retry, and the following pages on "show
 * more". The head (counters) is the first page's and stays as it was while the person pages on. An answer that comes back after the list moved
 * to another source (a new `read`), was retried or left is dropped, so rows of one list never land under another; a press while a page is on
 * its way is swallowed.
 *
 * `read` must keep its identity while the list is the same one - wrap it in `useCallback` over what names the list - because a new `read` is
 * a new list and starts again from the first page.
 */
export const useCursorPages = <Row extends { readonly id: string }, Head>(
  read: (cursor?: string) => Promise<CursorPage<Row, Head>>,
) => {
  const [load, setLoad] = useState<PagesLoad<Row, Head>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  /** Which load an answer belongs to; a new one (another list, a retry, leaving) makes every answer in flight stale. */
  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    const mine = generation.current;

    read()
      .then((page) => {
        if (generation.current !== mine) return;
        setLoad({
          status: 'ready',
          head: page.head,
          rows: page.rows,
          nextCursor: page.nextCursor,
          more: { status: 'idle' },
          focusRowId: null,
        });
      })
      .catch((error: unknown) => {
        if (generation.current === mine) setLoad({ status: 'failed', error });
      });

    return () => {
      generation.current += 1;
    };
  }, [read, attempt]);

  /** Reads the first page again, from the loading state. */
  const retry = () => {
    setLoad({ status: 'loading' });
    setAttempt((count) => count + 1);
  };

  /** Asks for the page after the rows shown. A press while a page is on its way, or on the last page, does nothing. */
  const loadMore = () => {
    if (load.status !== 'ready' || load.nextCursor === null || load.more.status === 'loading') {
      return;
    }
    const { nextCursor } = load;
    const mine = generation.current;
    setLoad({ ...load, more: { status: 'loading' } });

    read(nextCursor)
      .then((page) => {
        if (generation.current !== mine) return;
        setLoad((current) => {
          if (current.status !== 'ready') return current;
          const known = new Set(current.rows.map((row) => row.id));
          const added = page.rows.filter((row) => !known.has(row.id));
          return {
            ...current,
            rows: [...current.rows, ...added],
            nextCursor: page.nextCursor,
            more: { status: 'idle' },
            focusRowId: page.nextCursor === null ? (added[0]?.id ?? null) : null,
          };
        });
      })
      .catch((error: unknown) => {
        if (generation.current !== mine) return;
        setLoad((current) =>
          current.status === 'ready' ? { ...current, more: { status: 'failed', error } } : current,
        );
      });
  };

  /** The focus has been moved to the row it was owed to. Stable, so the effect that moves the focus runs only when a row is owed it. */
  const focusDone = useCallback(
    () =>
      setLoad((current) =>
        current.status === 'ready' ? { ...current, focusRowId: null } : current,
      ),
    [],
  );

  return { load, retry, loadMore, focusDone };
};
