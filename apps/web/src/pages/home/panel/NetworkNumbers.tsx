import { useId } from 'react';
import type { NetworkTotals } from '@app/shared';
import { NumberCards } from '../../../dna/money/NumberCards.js';
import { networkHeading, networkListLabel } from '../../../lib/bot-numbers/numbersWords.js';
import { NumbersNotes } from '../../../trading/numbers/NumbersNotes.js';
import { ResultCard } from '../../../trading/numbers/ResultCard.js';
import { TradesCard } from '../../../trading/numbers/TradesCard.js';
import { CARD_HEADING } from '../sectionStyles.js';
import { BalanceSumCard } from './BalanceSumCard.js';

/**
 * The numbers of the person's bots on ONE network: a heading that says which network and how many bots, the three cards (the balance, the
 * closed result, the trades) and what qualifies them. Testnet and real money are two blocks and never one sum. The notice about orders whose
 * outcome is unknown has an id of its own per network, so the cards it qualifies point at the right one.
 */
export const NetworkNumbers = ({ totals }: { readonly totals: NetworkTotals }) => {
  const headingId = useId();
  const noticeId = `home-numbers-unconfirmed-${totals.network}`;
  const describedBy = totals.trades.unconfirmed > 0 ? noticeId : undefined;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className={CARD_HEADING}>
        {networkHeading(totals.network, totals.bots)}
      </h3>
      <NumberCards label={networkListLabel(totals.network)} columns={3}>
        <BalanceSumCard balances={totals.balances} botsWithoutBalance={totals.botsWithoutBalance} />
        <ResultCard results={totals.results} describedBy={describedBy} />
        <TradesCard trades={totals.trades} />
      </NumberCards>
      <NumbersNotes numbers={totals} noticeId={noticeId} asOf={null} />
    </section>
  );
};
