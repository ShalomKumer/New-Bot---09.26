import { SECTION_HEADING } from '../../../dna/ui/headingStyles.js';
import { HOME_MONEY_HEADING } from '../../../home/panelContent.js';
import { BotStatusCard } from './BotStatusCard.js';
import { EmptyBalanceByBot } from './EmptyBalanceByBot.js';
import { EmptyFigures } from './EmptyFigures.js';
import type { PanelCounts } from './panelCounts.js';

/**
 * The money of the home for a person with no bots on the real exchange: the same section as `HomeMoneySection` - its heading, the cards of the
 * sums, the balance by bot beside the state of the bots - drawn empty, so the page does not change its shape when the first bot arrives. Nothing is
 * asked of the server (there is no bot to ask about), so it needs no state of loading and has no retry; the state of the bots is the real count, zero.
 */
export const EmptyMoneySection = ({ counts }: { readonly counts: PanelCounts }) => (
  <section aria-labelledby="home-numbers" className="flex flex-col gap-4">
    <h2 id="home-numbers" className={SECTION_HEADING}>
      {HOME_MONEY_HEADING}
    </h2>
    <EmptyFigures />
    <div className="grid grid-cols-1 gap-3 min-[720px]:grid-cols-2">
      <EmptyBalanceByBot />
      <BotStatusCard counts={counts} />
    </div>
  </section>
);
