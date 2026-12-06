import type { BotBalance } from '@app/shared';
import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { CardValue, NotYet } from '../../../dna/money/CardValue.js';
import { NumberCard } from '../../../dna/money/NumberCard.js';
import { Moment } from '../../../dna/ui/Moment.js';
import {
  BALANCE_IS_FREE,
  BALANCE_LABEL,
  BALANCE_LAST_TRY_FAILED,
  BALANCE_NOT_READ_WHILE_OFF,
  BALANCE_NOT_READ_YET,
  BALANCE_NOT_REFRESHED,
  BALANCE_READ_AT,
} from '../../../lib/bot-numbers/numbersWords.js';

export interface BalanceCardProps {
  /** What the balance reader last read, or `null` when it never did (not 0). */
  readonly balance: BotBalance | null;
  /** The bot is running: a bot that is not is not read, so its number can be older than its last trade. */
  readonly running: boolean;
}

/**
 * What the bot's sub-account holds of the coin it buys with (docs/design/data-pages.md, "The four numbers"): the free amount, with the moment
 * the exchange was asked. A reading that cannot be refreshed keeps its last value and says so, with the card's edge dark; one that was never
 * read says so in words and not as a zero.
 */
export const BalanceCard = ({ balance, running }: BalanceCardProps) => {
  if (balance === null) {
    return (
      <NumberCard
        label={BALANCE_LABEL}
        notes={[running ? BALANCE_NOT_READ_YET : BALANCE_NOT_READ_WHILE_OFF]}
      >
        <NotYet />
      </NumberCard>
    );
  }

  const notes = [
    <>
      {BALANCE_READ_AT}
      <Moment iso={balance.readAt} />. {BALANCE_IS_FREE}
    </>,
    ...(balance.lastReadFailed ? [BALANCE_LAST_TRY_FAILED] : []),
    ...(running ? [] : [BALANCE_NOT_REFRESHED]),
  ];

  return (
    <NumberCard label={BALANCE_LABEL} attention={balance.lastReadFailed} notes={notes}>
      <CardValue>
        <AssetAmount value={balance.free} asset={balance.asset} />
      </CardValue>
    </NumberCard>
  );
};
