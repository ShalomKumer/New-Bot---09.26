import type { BotTradeRow } from '@app/shared';
import { RowsCard } from '../../../dna/lists/RowsCard.js';
import { TRADES_LIST_LABEL } from '../../../lib/bot-trades/tradeWords.js';
import { TradeRow } from './TradeRow.js';

export interface TradeListProps {
  readonly trades: readonly BotTradeRow[];
}

/** The orders of a bot, newest first, as the rows of one card (the way the other lists of the site are drawn). */
export const TradeList = ({ trades }: TradeListProps) => (
  <RowsCard label={TRADES_LIST_LABEL}>
    {trades.map((trade) => (
      <TradeRow key={trade.id} trade={trade} />
    ))}
  </RowsCard>
);
