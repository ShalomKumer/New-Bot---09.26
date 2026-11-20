import { Link } from 'react-router';
import { StrategyTile } from '../../dna/trading/StrategyTile.js';
import { PairChips } from '../../dna/trading/PairChips.js';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { START_TRADING, STRATEGY_FACTS_LABEL, startLabel } from '../../trading/content.js';
import { StrategyStatusFlag } from './StrategyStatusFlag.js';
import type { Strategy } from './useStrategiesPage.js';

export interface StrategyRowProps {
  readonly strategy: Strategy;
  /** An operator also sees each strategy's state. */
  readonly showStatus: boolean;
}

/**
 * One strategy as a row of the list (docs/design/trading.md, round 1, "רשימה"): the tile, the name as the link to its page (the link
 * covers the whole row, so the row is one target and the button above it is another, never a link inside a link), the short
 * description and the chips, and at the end the outline button - the orange belongs to the page of the strategy (rule 2). Only an
 * active strategy can be started.
 */
export const StrategyRow = ({ strategy, showStatus }: StrategyRowProps) => (
  <li className="relative grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3.5 gap-y-3 border-t border-line px-4.5 py-4 first:border-t-0 min-[720px]:grid-cols-[auto_minmax(0,1fr)_auto]">
    <StrategyTile />
    <div className="flex min-w-0 flex-col gap-1.5">
      <h2 className="text-field font-semibold">
        <Link
          to={`/strategies/${strategy.id}`}
          className="outline-hidden after:absolute after:inset-0 focus-visible:after:outline-[2.5px] focus-visible:after:outline-ink focus-visible:after:outline-offset-[-4px]"
        >
          {strategy.name}
        </Link>
      </h2>
      {strategy.shortDescription !== undefined && (
        <p className="text-small text-muted">{strategy.shortDescription}</p>
      )}
      <PairChips
        symbol={strategy.symbol}
        timeframe={strategy.timeframe}
        exchanges={strategy.supportedExchanges}
        label={STRATEGY_FACTS_LABEL}
      />
    </div>
    <div className="col-span-full flex flex-wrap items-center justify-between gap-2 min-[720px]:col-auto min-[720px]:flex-nowrap min-[720px]:justify-end">
      {showStatus ? <StrategyStatusFlag status={strategy.status} /> : <span />}
      {strategy.status === 'active' && (
        <Link
          to={`/strategies/${strategy.id}/start`}
          aria-label={startLabel(strategy.name)}
          className={buttonClassName('outline', 'relative z-10')}
        >
          {START_TRADING}
        </Link>
      )}
    </div>
  </li>
);
