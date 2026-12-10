import type { NetworkTotals } from '@app/shared';
import { AssetAmount } from '../../dna/money/AssetAmount.js';
import { CardValue, NotYet } from '../../dna/money/CardValue.js';
import { NumberCard } from '../../dna/money/NumberCard.js';
import { Moment } from '../../dna/ui/Moment.js';
import {
  BALANCE_IS_FREE,
  BALANCE_SUM_OLDEST_AT,
  balanceSumNote,
  BALANCES_LABEL,
  BALANCES_NONE_READ,
  balancesPartialNote,
} from '../../lib/bot-numbers/numbersWords.js';

/**
 * What the sub-accounts of a person's bots on one network hold of the coin each buys with, added up per coin (docs/design/data-pages.md, "The
 * home: the money row"). A sum is never of more bots than were read: bots that were never read are counted aloud and the card's edge is dark, so
 * a partial number is never taken for the whole. Two coins are two values, never one total. No reading at all is the words, not a zero.
 */
export const BalanceSumCard = ({
  balances,
  botsWithoutBalance,
  label = BALANCES_LABEL,
}: Pick<NetworkTotals, 'balances' | 'botsWithoutBalance'> & {
  /** The card's name; the home names it by the bot or the number of bots, the operator's page keeps the usual one. */
  readonly label?: string;
}) => {
  if (balances.length === 0) {
    return (
      <NumberCard label={label} notes={[BALANCES_NONE_READ]}>
        <NotYet />
      </NumberCard>
    );
  }

  const several = balances.length > 1;
  const partial = botsWithoutBalance > 0;
  const notes = [
    ...balances.map((sum) => (
      <span key={sum.asset}>
        {balanceSumNote(sum.bots, several ? sum.asset : null)} {BALANCE_SUM_OLDEST_AT}
        <Moment iso={sum.oldestReadAt} />.
      </span>
    )),
    BALANCE_IS_FREE,
    ...(partial ? [balancesPartialNote(botsWithoutBalance)] : []),
  ];

  return (
    <NumberCard label={label} attention={partial} notes={notes}>
      {balances.map((sum) => (
        <CardValue key={sum.asset}>
          <AssetAmount value={sum.free} asset={sum.asset} />
        </CardValue>
      ))}
    </NumberCard>
  );
};
