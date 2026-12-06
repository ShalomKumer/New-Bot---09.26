import { useEffect, useRef } from 'react';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { loadErrorView } from '../../../lib/loadError.js';
import {
  HISTORY_EMPTY,
  HISTORY_FACTS,
  HISTORY_HEADING,
  HISTORY_PRICE_NOTE,
  SHOW_MORE,
  shownCount,
} from '../../../lib/strategy-history/historyWords.js';
import { HistoryCounters } from './HistoryCounters.js';
import { HistoryList } from './HistoryList.js';
import { HistoryLoadError } from './HistoryLoadError.js';
import { historyRowId } from './HistoryRow.js';
import { useStrategyHistory } from './useStrategyHistory.js';

export interface StrategyHistorySectionProps {
  readonly strategyId: string;
  /** The pair the strategy trades now. */
  readonly symbol: string;
  readonly asOperator: boolean;
}

/**
 * A strategy's history of signals, below the button of its page and never between the risk and the button (rule 26 of
 * docs/design/data-pages.md): facts only, with no percent and no result, and the sentence that a past result says nothing about a future one
 * in EVERY state. It is one section with its heading in every state, so the place a retry moves the focus to is always there. It asks for its
 * own data, so a history that cannot be read never hides the strategy's page. Key it by the strategy: rows of one never stand under another.
 */
export const StrategyHistorySection = ({
  strategyId,
  symbol,
  asOperator,
}: StrategyHistorySectionProps) => {
  const { load, retry, loadMore, focusDone } = useStrategyHistory({ strategyId, asOperator });
  const heading = useRef<HTMLHeadingElement>(null);
  const focusRowId = load.status === 'ready' ? load.focusRowId : null;

  // The last page takes the button with it: the focus goes to the first row that page added.
  useEffect(() => {
    if (focusRowId === null) return;
    document.getElementById(historyRowId(focusRowId))?.focus();
    focusDone();
  }, [focusRowId, focusDone]);

  return (
    <section aria-labelledby="strategy-history" className="flex flex-col gap-4">
      <h2
        id="strategy-history"
        ref={heading}
        tabIndex={-1}
        className={`${SECTION_HEADING} outline-none`}
      >
        {HISTORY_HEADING}
      </h2>
      <p className="text-small text-muted">{HISTORY_FACTS}</p>

      {load.status === 'loading' && <LoadingState onRefresh={retry} />}

      {load.status === 'failed' && (
        <HistoryLoadError
          error={load.error}
          onRetry={() => {
            retry();
            heading.current?.focus();
          }}
        />
      )}

      {load.status === 'ready' && load.summary.total === 0 && (
        <p className="text-muted">{HISTORY_EMPTY}</p>
      )}

      {load.status === 'ready' && load.summary.total > 0 && (
        <>
          <HistoryCounters summary={load.summary} />
          <p role="status" className="text-small text-muted">
            {shownCount(load.rows.length, load.summary.total)}
          </p>
          <HistoryList rows={load.rows} currentSymbol={symbol} />
          <p className="text-small text-muted">{HISTORY_PRICE_NOTE}</p>

          {load.more.status === 'failed' && (
            // The rows already shown stay, and the button below is the retry: nothing moves the focus.
            <Alert tone="error">{loadErrorView(load.more.error).message}</Alert>
          )}
          {load.nextCursor !== null && (
            <div className="flex justify-center">
              <Button variant="outline" loading={load.more.status === 'loading'} onClick={loadMore}>
                {SHOW_MORE}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
};
