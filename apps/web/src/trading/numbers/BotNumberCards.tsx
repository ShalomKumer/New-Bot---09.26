import type { BotNumbers } from '@app/shared';
import { NumberCards, type NumberCardsProps } from '../../dna/money/NumberCards.js';
import { NUMBERS_LIST_LABEL } from '../../lib/bot-numbers/numbersWords.js';
import { BalanceCard } from './BalanceCard.js';
import { PositionCard } from './PositionCard.js';
import { ResultCard } from './ResultCard.js';
import { TradesCard } from './TradesCard.js';
import { UNCONFIRMED_NOTICE_ID } from './UnconfirmedNotice.js';

export interface BotNumberCardsProps {
  readonly numbers: BotNumbers;
  /** The bot is running: a bot that is not is not read, and its balance says so. */
  readonly running: boolean;
  readonly columns?: NumberCardsProps['columns'];
  /** The id of the notice about unconfirmed orders that `NumbersNotes` shows beside these cards, when it is not the bot page's. */
  readonly noticeId?: string;
  /** The name of the list, when a page has more than one bot's cards and each must be told apart. */
  readonly label?: string;
}

/**
 * The four cards of one bot - balance, closed result, trades, open position - with the two that an order of unknown outcome may have changed
 * pointing at its notice. The same group is the bot page's and the operator's view of a person's bot.
 */
export const BotNumberCards = ({
  numbers,
  running,
  columns = 2,
  noticeId = UNCONFIRMED_NOTICE_ID,
  label = NUMBERS_LIST_LABEL,
}: BotNumberCardsProps) => {
  const describedBy = numbers.trades.unconfirmed > 0 ? noticeId : undefined;

  return (
    <NumberCards label={label} columns={columns}>
      <BalanceCard balance={numbers.balance} running={running} />
      <ResultCard results={numbers.results} describedBy={describedBy} />
      <TradesCard trades={numbers.trades} />
      <PositionCard positions={numbers.openPositions} describedBy={describedBy} />
    </NumberCards>
  );
};
