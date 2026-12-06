import type { BotTradeCounts } from '@app/shared';
import { CardValue, NotYet } from '../../../dna/money/CardValue.js';
import { NumberCard } from '../../../dna/money/NumberCard.js';
import { Num } from '../../../dna/ui/Num.js';
import {
  buysAndSells,
  didNotTradeNote,
  TRADES_LABEL,
  TRADES_ONLY_CONFIRMED,
  unconfirmedCountNote,
  waitingNote,
} from '../../../lib/bot-numbers/numbersWords.js';

/**
 * How many orders of the bot the exchange confirmed, and what became of the rest, by what the site can say of each (docs/design/data-pages.md,
 * "The four numbers"). The number is the confirmed buys and sells; an order that was sent and never confirmed is a count of its own and never
 * "did not trade" (ADR-9: it may have traded).
 */
export const TradesCard = ({ trades }: { readonly trades: BotTradeCounts }) => {
  const confirmed = trades.confirmedBuys + trades.confirmedSells;
  const notes = [
    ...(confirmed > 0 ? [buysAndSells(trades.confirmedBuys, trades.confirmedSells)] : []),
    ...(trades.didNotTrade > 0 ? [didNotTradeNote(trades.didNotTrade)] : []),
    ...(trades.waiting > 0 ? [waitingNote(trades.waiting)] : []),
    ...(trades.unconfirmed > 0 ? [unconfirmedCountNote(trades.unconfirmed)] : []),
    TRADES_ONLY_CONFIRMED,
  ];

  return (
    <NumberCard label={TRADES_LABEL} notes={notes}>
      {confirmed === 0 ? (
        <NotYet />
      ) : (
        <CardValue>
          <Num>{confirmed}</Num>
        </CardValue>
      )}
    </NumberCard>
  );
};
