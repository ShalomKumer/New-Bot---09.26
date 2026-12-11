import { useAmounts } from '../../contexts/amounts/AmountsContext.js';
import { digitsForCoin, QUANTITY_DIGITS } from '../../lib/money/coinDigits.js';
import { CANNOT_SHOW_AMOUNT, LESS_THAN } from '../../lib/money/amountWords.js';
import { formatAmount } from '../../lib/money/displayAmount.js';
import { HiddenAmount } from './HiddenAmount.js';

export interface AssetAmountProps {
  /** A decimal string as the API sends it. */
  readonly value: string;
  /** The coin it is an amount of: an amount always names its own coin. */
  readonly asset: string;
  /** A quantity of a coin (what a position holds) is shown with all its digits and without the zeros at the end; money is not. */
  readonly quantity?: boolean;
}

/**
 * An amount that cannot be negative - a balance, a quantity, a cost - with its coin, rounded for display only. A value smaller than the last
 * digit says "less than" and never shows 0; text that is not an amount shows words and no number, never a guess.
 */
export const AssetAmount = ({ value, asset, quantity = false }: AssetAmountProps) => {
  const { hidden } = useAmounts();
  // The person asked to hide their amounts: nothing of the figure is computed, so nothing of it can reach the page.
  if (hidden) return <HiddenAmount asset={asset} />;

  const digits = quantity ? QUANTITY_DIGITS : digitsForCoin(asset);
  const amount = formatAmount(value, digits, { trim: digits === QUANTITY_DIGITS });
  // A balance, a quantity or a cost has no minus: a minus here is not an amount this page understands, and dropping it would show a loss as a sum.
  if (amount === null || amount.sign === 'negative') return <span>{CANNOT_SHOW_AMOUNT}</span>;

  return (
    <span>
      {amount.belowLastDigit && <>{LESS_THAN}</>}
      <bdi className="num whitespace-nowrap">
        {amount.text} {asset}
      </bdi>
    </span>
  );
};
