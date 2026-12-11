import { CardValue, NotYet } from '../../../dna/money/CardValue.js';
import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { NumberCard } from '../../../dna/money/NumberCard.js';
import {
  POSITIONS_SUM_LABEL,
  POSITIONS_SUM_NONE_NOTE,
  positionsSumNote,
} from '../../../home/panelContent.js';
import { POSITION_COST_INCLUDES_FEES } from '../../../lib/bot-numbers/numbersWords.js';
import type { PositionSum } from './homeMoney.js';

/**
 * What the bots hold and have not sold, as ONE card: the cost of the open positions summed per coin (a coin is never added to another), and
 * the words that the cost includes the fees and that the value of the coin today is not shown (H1: the site reads no live price).
 * Nothing held is "אין עדיין" with its reason, never a 0.
 */
export const PositionSumCard = ({ sums }: { readonly sums: readonly PositionSum[] }) => {
  if (sums.length === 0) {
    return (
      <NumberCard label={POSITIONS_SUM_LABEL} notes={[POSITIONS_SUM_NONE_NOTE]}>
        <NotYet />
      </NumberCard>
    );
  }

  return (
    <NumberCard
      label={POSITIONS_SUM_LABEL}
      notes={[
        ...sums.map((sum) =>
          sums.length > 1
            ? `${sum.asset}: ${positionsSumNote(sum.positions)}`
            : positionsSumNote(sum.positions),
        ),
        POSITION_COST_INCLUDES_FEES,
      ]}
    >
      {sums.map((sum) => (
        <CardValue key={sum.asset}>
          <AssetAmount value={sum.cost} asset={sum.asset} />
        </CardValue>
      ))}
    </NumberCard>
  );
};
