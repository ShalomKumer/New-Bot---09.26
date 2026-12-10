import type { ReactNode } from 'react';
import type { BotNumbers } from '@app/shared';
import { AssetAmount } from '../../../dna/money/AssetAmount.js';
import { SignedAmount } from '../../../dna/money/SignedAmount.js';
import { CELL_WORDS } from '../../../home/panelContent.js';
import { buysAndSells } from '../../../lib/bot-numbers/numbersWords.js';
import { NOT_YET } from '../../../lib/money/amountWords.js';
import type { HomeNumbersLoad } from './useHomeNumbers.js';

/** The small "nothing yet" of a figure in a row: never a 0, which would say that something happened and came to nothing. */
const NotYet = () => <span className="text-muted">{NOT_YET}</span>;

/**
 * One figure of a bot's row, whatever the state of the numbers: while they load, "נטען…"; when they could not be read, "לא נטען" (the bots
 * themselves are there all the same); for a person whose documents are not accepted - the API closes the numbers then - nothing; and
 * the figure when the answer has this bot. A bot the answer does not hold has no figure: a dash, never a zero.
 */
export const MoneyCell = ({
  load,
  numbers,
  children,
}: {
  readonly load: HomeNumbersLoad;
  readonly numbers: BotNumbers | undefined;
  readonly children: (numbers: BotNumbers) => ReactNode;
}) => {
  if (load.status === 'loading') return <span className="text-muted">{CELL_WORDS.loading}</span>;
  if (load.status === 'failed') return <span className="text-muted">{CELL_WORDS.failed}</span>;
  if (load.status !== 'ready' || numbers === undefined) {
    return <span className="text-muted">{CELL_WORDS.none}</span>;
  }
  return <>{children(numbers)}</>;
};

/** The free balance of the bot, and a short word when the last try to read it failed (the amount may be old). */
export const BalanceFigure = ({ numbers }: { readonly numbers: BotNumbers }) => {
  const { balance } = numbers;
  if (balance === null) return <NotYet />;
  return (
    <span className="flex flex-col gap-0.5">
      <AssetAmount value={balance.free} asset={balance.asset} />
      {balance.lastReadFailed && (
        <span className="text-small text-muted">{CELL_WORDS.balanceMaybeOld}</span>
      )}
    </span>
  );
};

/** What the bot holds and has not sold: its cost in the quote coin and the quantity; "אין" - the plain word - when it holds nothing. */
export const PositionFigure = ({ numbers }: { readonly numbers: BotNumbers }) => {
  if (numbers.openPositions.length === 0) return <span>{CELL_WORDS.none}</span>;
  return (
    <span className="flex flex-col gap-1">
      {numbers.openPositions.map((position) => (
        <span key={position.symbol} className="flex flex-col">
          <AssetAmount value={position.cost} asset={position.quoteAsset} />
          <span className="text-small text-muted">
            <AssetAmount value={position.quantity} asset={position.baseAsset} quantity />
          </span>
        </span>
      ))}
    </span>
  );
};

/** The closed result per quote coin, with its arrow and word; "אין עדיין" until the bot closes a sell the exchange confirmed. */
export const ResultFigure = ({ numbers }: { readonly numbers: BotNumbers }) => {
  const closed = numbers.results.filter((result) => result.closedResult !== null);
  if (closed.length === 0) return <NotYet />;
  return (
    <span className="flex flex-col gap-1">
      {closed.map((result) => (
        <SignedAmount
          key={result.quoteAsset}
          value={result.closedResult ?? '0'}
          asset={result.quoteAsset}
        />
      ))}
    </span>
  );
};

/** The confirmed buys and sells, in words; "אין עדיין" before the first. */
export const TradesFigure = ({ numbers }: { readonly numbers: BotNumbers }) => {
  const { confirmedBuys, confirmedSells } = numbers.trades;
  if (confirmedBuys + confirmedSells === 0) return <NotYet />;
  return <span>{buysAndSells(confirmedBuys, confirmedSells)}</span>;
};
