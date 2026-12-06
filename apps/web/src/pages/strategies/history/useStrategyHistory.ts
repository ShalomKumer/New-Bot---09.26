import { useCallback, useEffect, useRef, useState } from 'react';
import type { StrategySignalRow, StrategySignalsSummary } from '@app/shared';
import { useStrategySignalsClient } from '../../../contexts/StrategySignalsClientContext.js';

/** What the second and later pages are doing: nothing, being asked for, or the last ask failed (the rows already shown stay). */
export type MoreState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: unknown };

/** Where the history of one strategy is: on its way, not read, or read - the counters of the first page, the rows so far and the way to more. */
export type HistoryLoad =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly error: unknown }
  | {
      readonly status: 'ready';
      readonly summary: StrategySignalsSummary;
      readonly rows: readonly StrategySignalRow[];
      readonly nextCursor: string | null;
      readonly more: MoreState;
      /**
       * The first row of the page that ended the list, until the page has moved the focus to it: the button the person pressed leaves
       * with the last page, and focus must not be lost with it (iron rule A3).
       */
      readonly focusRowId: string | null;
    };

export interface UseStrategyHistoryOptions {
  readonly strategyId: string;
  /** The operator reads a strategy of any state, through a route of their own. */
  readonly asOperator: boolean;
}

/**
 * The history of one strategy's signals: the first page when the section arrives and again on a retry, and the following pages on "show
 * more". The counters are the first page's and stay as they were while the person pages on. An answer that comes back after the section
 * moved to another strategy, was retried or left is dropped, so rows of one strategy never land under another; a press while a page is
 * on its way is swallowed.
 */
export const useStrategyHistory = ({ strategyId, asOperator }: UseStrategyHistoryOptions) => {
  const client = useStrategySignalsClient();
  const [load, setLoad] = useState<HistoryLoad>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  /** Which load an answer belongs to; a new one (another strategy, a retry, leaving) makes every answer in flight stale. */
  const generation = useRef(0);

  /** Reads one page: the first without a cursor, a later one with the cursor of the page before - from the operator's route or the person's. */
  const read = useCallback(
    (cursor?: string) =>
      asOperator
        ? client.forStrategyAsOperator(strategyId, cursor)
        : client.forStrategy(strategyId, cursor),
    [client, strategyId, asOperator],
  );

  useEffect(() => {
    generation.current += 1;
    const mine = generation.current;

    read()
      .then((page) => {
        if (generation.current !== mine) return;
        setLoad(
          page.summary === null
            ? { status: 'failed', error: new Error('The first page came without its counters') }
            : {
                status: 'ready',
                summary: page.summary,
                rows: page.signals,
                nextCursor: page.nextCursor,
                more: { status: 'idle' },
                focusRowId: null,
              },
        );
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
          const added = page.signals.filter((row) => !known.has(row.id));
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
