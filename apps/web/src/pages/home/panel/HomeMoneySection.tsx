import { useRef } from 'react';
import type { Connection } from '../../../api/botsClient.js';
import { LoadErrorCard } from '../../../dna/system/LoadErrorCard.js';
import { LoadingState } from '../../../dna/system/LoadingState.js';
import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { HOME_MONEY_HEADING } from '../../../home/panelContent.js';
import { BalanceByBot } from './BalanceByBot.js';
import { BotStatusCard } from './BotStatusCard.js';
import { balanceShares, numbersById, realTotalsOf } from './homeMoney.js';
import { MoneyCards } from './MoneyCards.js';
import type { PanelCounts } from './panelCounts.js';
import type { HomeNumbersLoad } from './useHomeNumbers.js';

/**
 * The money of the signed-in home, for a person who has bots on the real exchange (the page mounts it only then): the cards of the sums, the
 * balance by bot beside the state of the bots. The section keeps its heading while the numbers load, fail and show, so the place a retry moves
 * the focus to is always there (A3); a failure is the quiet card (the page already has its one filled button), and the state of the bots
 * is there all the same - it does not come from the numbers. A person whose documents are not accepted has no numbers to ask for, and the
 * page's own note says so: nothing is added here.
 */
export const HomeMoneySection = ({
  numbers,
  bots,
  counts,
  onRetry,
}: {
  readonly numbers: HomeNumbersLoad;
  readonly bots: readonly Connection[];
  readonly counts: PanelCounts;
  readonly onRetry: () => void;
}) => {
  const heading = useRef<HTMLHeadingElement>(null);

  // A person whose documents are not accepted has no numbers to ask for, and the page's own note says so: no second one here, and no heading of
  // money. The state of the bots is not money and stays.
  if (numbers.status === 'idle' || numbers.status === 'needs-documents') {
    return <BotStatusCard counts={counts} />;
  }

  const totals = numbers.status === 'ready' ? realTotalsOf(numbers.numbers.totals) : null;
  const shares =
    numbers.status === 'ready' ? balanceShares(bots, numbersById(numbers.numbers.bots)) : null;

  return (
    <section aria-labelledby="home-numbers" className="flex flex-col gap-4">
      <h2
        id="home-numbers"
        ref={heading}
        tabIndex={-1}
        className={`${SECTION_HEADING} outline-none`}
      >
        {HOME_MONEY_HEADING}
      </h2>

      {numbers.status === 'loading' && <LoadingState onRefresh={onRetry} />}

      {numbers.status === 'failed' && (
        <LoadErrorCard
          error={numbers.error}
          quiet
          withHomeLink={false}
          onRetry={() => {
            onRetry();
            heading.current?.focus();
          }}
        />
      )}

      {numbers.status === 'ready' && totals !== null && (
        <MoneyCards totals={totals} entries={numbers.numbers.bots} bots={bots} />
      )}

      <div className="grid grid-cols-1 gap-3 min-[720px]:grid-cols-2">
        {numbers.status === 'ready' && <BalanceByBot shares={shares} />}
        <BotStatusCard counts={counts} />
      </div>
    </section>
  );
};
