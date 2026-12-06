import type { StrategySignalsSummary } from '@app/shared';
import { CardValue, NotYet } from '../../../dna/money/CardValue.js';
import { NumberCard } from '../../../dna/money/NumberCard.js';
import { NumberCards } from '../../../dna/money/NumberCards.js';
import { Moment } from '../../../dna/ui/Moment.js';
import { Num } from '../../../dna/ui/Num.js';
import {
  BUYS_LABEL,
  COUNTERS_LABEL,
  LAST_LABEL,
  SELLS_LABEL,
  TOTAL_LABEL,
} from '../../../lib/strategy-history/historyWords.js';

/** A count of signals: a side that sent none is "אין עדיין" and never 0 (rule 25 of docs/design/data-pages.md). */
const Count = ({ value }: { readonly value: number }) =>
  value === 0 ? (
    <NotYet />
  ) : (
    <CardValue>
      <Num>{value}</Num>
    </CardValue>
  );

/**
 * The four counters of a strategy's history (docs/design/data-pages.md): how many signals it sent, how many of them buys and sells, and when
 * the last one came. Counts and a moment, nothing about what any of it earned. The first page's, and they stay while the person pages on.
 */
export const HistoryCounters = ({ summary }: { readonly summary: StrategySignalsSummary }) => (
  <NumberCards label={COUNTERS_LABEL} columns={4}>
    <NumberCard label={TOTAL_LABEL} notes={[]}>
      <Count value={summary.total} />
    </NumberCard>
    <NumberCard label={BUYS_LABEL} notes={[]}>
      <Count value={summary.buys} />
    </NumberCard>
    <NumberCard label={SELLS_LABEL} notes={[]}>
      <Count value={summary.sells} />
    </NumberCard>
    <NumberCard label={LAST_LABEL} notes={[]}>
      {summary.lastAt === null ? (
        <NotYet />
      ) : (
        // A moment is longer than a count: at the size of the numbers it breaks over three lines, so it is set in the size of a field.
        <p className="text-field leading-snug font-semibold">
          <Moment iso={summary.lastAt} />
        </p>
      )}
    </NumberCard>
  </NumberCards>
);
