import type { StrategySignalRow } from '@app/shared';
import { RowsCard } from '../../../dna/lists/RowsCard.js';
import { LIST_LABEL } from '../../../lib/strategy-history/historyWords.js';
import { HistoryRow } from './HistoryRow.js';

export interface HistoryListProps {
  readonly rows: readonly StrategySignalRow[];
  readonly currentSymbol: string;
}

/** The signals of a strategy, newest first, as the rows of one card (the way the other lists of the site are drawn). */
export const HistoryList = ({ rows, currentSymbol }: HistoryListProps) => (
  <RowsCard label={LIST_LABEL}>
    {rows.map((signal) => (
      <HistoryRow key={signal.id} signal={signal} currentSymbol={currentSymbol} />
    ))}
  </RowsCard>
);
