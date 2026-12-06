import type { BotQuoteResult } from '@app/shared';
import { CardValue, NotYet } from '../../dna/money/CardValue.js';
import { NumberCard } from '../../dna/money/NumberCard.js';
import { SignedAmount } from '../../dna/money/SignedAmount.js';
import {
  closedSellsNote,
  noClosedSellNote,
  RESULT_LABEL,
  RESULT_LEAVES_OPEN_OUT,
  RESULT_NOT_YET,
} from '../../lib/bot-numbers/numbersWords.js';

export interface ResultCardProps {
  /** One per quote coin: a result in one coin is never added to a result in another. */
  readonly results: readonly BotQuoteResult[];
  /** The id of the notice about orders whose outcome is not known, when there is one: the result may be off. */
  readonly describedBy?: string | undefined;
}

/**
 * What the bot's closed sells earned, after commissions (docs/design/data-pages.md, "The four numbers"), in each coin it has a result in.
 * A coin that has not closed a sell has no result - the words, never 0. An open position is not in it, and the card says so.
 */
export const ResultCard = ({ results, describedBy }: ResultCardProps) => {
  const several = results.length > 1;
  const closed = results.filter((result) => result.closedResult !== null);
  const notes = [
    // No closed sell in any coin: say what makes a result, instead of leaving the words alone.
    ...(closed.length === 0
      ? [RESULT_NOT_YET]
      : closed.map((result) =>
          closedSellsNote(result.closedSells, several ? result.quoteAsset : null),
        )),
    // With results in more than one coin, a coin without one says which it is: a bare "not yet" would have no coin.
    ...(several && closed.length > 0
      ? results
          .filter((result) => result.closedResult === null)
          .map((result) => noClosedSellNote(result.quoteAsset))
      : []),
    RESULT_LEAVES_OPEN_OUT,
  ];

  return (
    <NumberCard label={RESULT_LABEL} notes={notes} describedBy={describedBy}>
      {results.length === 0 ? (
        <NotYet />
      ) : (
        results.map((result) =>
          result.closedResult === null ? (
            <NotYet key={result.quoteAsset} />
          ) : (
            <CardValue key={result.quoteAsset}>
              <SignedAmount value={result.closedResult} asset={result.quoteAsset} />
            </CardValue>
          ),
        )
      )}
    </NumberCard>
  );
};
