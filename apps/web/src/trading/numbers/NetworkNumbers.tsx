import { useId } from 'react';
import type { NetworkTotals } from '@app/shared';
import { NumberCards, type NumberCardsProps } from '../../dna/money/NumberCards.js';
import { CARD_HEADING } from '../../dna/ui/headingStyles.js';
import { networkHeading, networkListLabel } from '../../lib/bot-numbers/numbersWords.js';
import { BalanceSumCard } from './BalanceSumCard.js';
import { NumbersNotes } from './NumbersNotes.js';
import { ResultCard } from './ResultCard.js';
import { TradesCard } from './TradesCard.js';

export interface NetworkNumbersProps {
  readonly totals: NetworkTotals;
  /** How many cards fit in a row from 720 px: three where the block has the page's width, two in a column beside another. */
  readonly columns?: NumberCardsProps['columns'];
  /** What the unique ids of the block start with, so that two places on a page never share one. */
  readonly idPrefix?: string;
}

/**
 * The numbers of the person's bots on ONE network: a heading that says which network and how many bots, the three cards (the balance, the
 * closed result, the trades) and what qualifies them. Testnet and real money are two blocks and never one sum. The notice about orders whose
 * outcome is unknown has an id of its own per network, so the cards it qualifies point at the right one. The same block is the home's and the
 * operator's.
 */
export const NetworkNumbers = ({
  totals,
  columns = 3,
  idPrefix = 'home-numbers',
}: NetworkNumbersProps) => {
  const headingId = useId();
  const noticeId = `${idPrefix}-unconfirmed-${totals.network}`;
  const describedBy = totals.trades.unconfirmed > 0 ? noticeId : undefined;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className={CARD_HEADING}>
        {networkHeading(totals.network, totals.bots)}
      </h3>
      <NumberCards label={networkListLabel(totals.network)} columns={columns}>
        <BalanceSumCard balances={totals.balances} botsWithoutBalance={totals.botsWithoutBalance} />
        <ResultCard results={totals.results} describedBy={describedBy} />
        <TradesCard trades={totals.trades} />
      </NumberCards>
      <NumbersNotes numbers={totals} noticeId={noticeId} asOf={null} />
    </section>
  );
};
