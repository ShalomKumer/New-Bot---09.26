import type { StrategySignalRow } from '@app/shared';
import { Moment } from '../../../dna/ui/Moment.js';
import { Num } from '../../../dna/ui/Num.js';
import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { SIDE_WORDS } from '../../../lib/bots/proposalWords.js';
import { PAIR_THEN, PRICE_LABEL } from '../../../lib/strategy-history/historyWords.js';
import { formatWrittenPrice } from '../../../lib/money/writtenPrice.js';

/** The id a row has in the page, so the focus can be sent to it. */
export const historyRowId = (id: string): string => `signal-row-${id}`;

export interface HistoryRowProps {
  readonly signal: StrategySignalRow;
  /** The pair the strategy trades now: a row of another pair says its own. */
  readonly currentSymbol: string;
}

/**
 * One signal: the side in words (a quiet flag with no icon and no colour, so a side is never read as a gain or a loss), the moment the site
 * received it and the price that came with it. A row is facts: it has nothing about what the signal earned. It is focusable by script only,
 * so that the focus can land on the first row a page adds when that page leaves no button behind - and it keeps the ring of the focus (drawn
 * inside the card, as the rows of the security log do), because a keyboard user must see where the focus went (iron rule A3, WCAG 2.4.7).
 */
export const HistoryRow = ({ signal, currentSymbol }: HistoryRowProps) => (
  <li
    id={historyRowId(signal.id)}
    tabIndex={-1}
    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 focus-visible:outline-offset-[-4px]"
  >
    <div className="flex flex-wrap items-center gap-3">
      <Flag kind="quiet">{SIDE_WORDS[signal.action]}</Flag>
      <span className="text-small text-muted">
        <Moment iso={signal.receivedAt} />
      </span>
    </div>
    <p className="text-small">
      <span className="text-muted">{PRICE_LABEL}</span>{' '}
      <Num>{formatWrittenPrice(signal.price)}</Num>
    </p>
    {signal.symbol !== currentSymbol && (
      <p className="w-full text-small text-muted">
        {PAIR_THEN} <Num>{signal.symbol}</Num>
      </p>
    )}
  </li>
);
