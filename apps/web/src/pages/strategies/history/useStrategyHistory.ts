import { useCallback } from 'react';
import type { StrategySignalRow, StrategySignalsSummary } from '@app/shared';
import { useStrategySignalsClient } from '../../../contexts/StrategySignalsClientContext.js';
import {
  useCursorPages,
  type CursorPage,
  type MoreState,
  type PagesLoad,
} from '../../../hooks/useCursorPages.js';

/** Where the history of one strategy is: on its way, not read, or read - the counters of the first page, the rows so far and the way to more. */
export type HistoryLoad =
  | Exclude<PagesLoad<StrategySignalRow, StrategySignalsSummary>, { readonly status: 'ready' }>
  | {
      readonly status: 'ready';
      readonly summary: StrategySignalsSummary;
      readonly rows: readonly StrategySignalRow[];
      readonly nextCursor: string | null;
      readonly more: MoreState;
      readonly focusRowId: string | null;
    };

export interface UseStrategyHistoryOptions {
  readonly strategyId: string;
  /** The operator reads a strategy of any state, through a route of their own. */
  readonly asOperator: boolean;
}

/**
 * The history of one strategy's signals: the paging of `useCursorPages` (stale answers dropped, a press while a page is on its way
 * swallowed, the focus owed to the first row of the page that ends the list) with the counters of the first page as its head. A first page that
 * came without its counters is a failed load: nothing is drawn without them.
 */
export const useStrategyHistory = ({ strategyId, asOperator }: UseStrategyHistoryOptions) => {
  const client = useStrategySignalsClient();

  /** Reads one page: the first without a cursor, a later one with the cursor of the page before - from the operator's route or the person's. */
  const read = useCallback(
    async (
      cursor?: string,
    ): Promise<CursorPage<StrategySignalRow, StrategySignalsSummary | null>> => {
      const page = await (asOperator
        ? client.forStrategyAsOperator(strategyId, cursor)
        : client.forStrategy(strategyId, cursor));
      return { rows: page.signals, nextCursor: page.nextCursor, head: page.summary };
    },
    [client, strategyId, asOperator],
  );

  const { load: pages, retry, loadMore, focusDone } = useCursorPages(read);

  let load: HistoryLoad;
  if (pages.status !== 'ready') {
    load = pages;
  } else {
    const { head, ...rest } = pages;
    load =
      head === null
        ? { status: 'failed', error: new Error('The first page came without its counters') }
        : { ...rest, summary: head };
  }

  return { load, retry, loadMore, focusDone };
};
