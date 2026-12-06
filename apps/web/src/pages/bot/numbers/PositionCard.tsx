import type { BotOpenPosition } from '@app/shared';
import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { CardValue } from '../../../dna/money/CardValue.js';
import { NumberCard } from '../../../dna/money/NumberCard.js';
import {
  POSITION_COST,
  POSITION_COST_INCLUDES_FEES,
  POSITION_LABEL,
  POSITION_NONE,
  POSITION_NONE_NOTE,
} from '../../../lib/bot-numbers/numbersWords.js';

export interface PositionCardProps {
  readonly positions: readonly BotOpenPosition[];
  /** The id of the notice about orders whose outcome is not known, when there is one: the position may be off. */
  readonly describedBy?: string | undefined;
}

/**
 * What the bot bought and has not sold, on its present sub-account (docs/design/data-pages.md, "The four numbers"): the quantity of each coin
 * with what it cost, commissions included. The cost is what was paid, never a value today - no source of rates exists to say what it is worth.
 */
export const PositionCard = ({ positions, describedBy }: PositionCardProps) => (
  <NumberCard
    label={POSITION_LABEL}
    notes={[positions.length === 0 ? POSITION_NONE_NOTE : POSITION_COST_INCLUDES_FEES]}
    describedBy={describedBy}
  >
    {positions.length === 0 ? (
      <p className="text-section leading-tight font-semibold text-muted">{POSITION_NONE}</p>
    ) : (
      positions.map((position) => (
        <div key={position.symbol} className="flex flex-col gap-0.5">
          <CardValue>
            <AssetAmount value={position.quantity} asset={position.baseAsset} quantity />
          </CardValue>
          <p className="text-small text-muted">
            {POSITION_COST}
            <AssetAmount value={position.cost} asset={position.quoteAsset} />
          </p>
        </div>
      ))
    )}
  </NumberCard>
);
