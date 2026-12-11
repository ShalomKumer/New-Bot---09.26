import { ArrowDownIcon, ArrowUpIcon } from '../icons/icons.js';
import { CANNOT_SHOW_AMOUNT, MINUS_SIGN, RESULT_WORDS } from '../../lib/money/amountWords.js';
import { digitsForCoin } from '../../lib/money/coinDigits.js';
import { useAmounts } from '../../contexts/amounts/AmountsContext.js';
import { formatAmount } from '../../lib/money/displayAmount.js';
import { HiddenAmount } from './HiddenAmount.js';

export interface SignedAmountProps {
  /** A decimal string as the API sends it, with a minus in front of a loss. */
  readonly value: string;
  /** The coin the result is in. */
  readonly asset: string;
}

/**
 * A result that can be a gain or a loss (rule 4 of docs/design.md): the number and its arrow in `up` or `down`, always with the sign and the
 * word, so the colour is never the only thing that says which it is. Zero is neither: no arrow, no colour, and its own words. A result smaller
 * than the last digit is a gain or a loss "of less than" that digit - the word carries the sign then, and the page never shows it as 0.
 * Text that is not an amount shows words and no number.
 */
export const SignedAmount = ({ value, asset }: SignedAmountProps) => {
  const { hidden } = useAmounts();
  // Hidden, the amount shows neither its figure nor whether it is a gain or a loss.
  if (hidden) return <HiddenAmount asset={asset} />;

  const amount = formatAmount(value, digitsForCoin(asset));
  if (amount === null) return <span className="text-muted">{CANNOT_SHOW_AMOUNT}</span>;

  if (amount.sign === 'zero') {
    return (
      <span className="inline-flex flex-wrap items-baseline gap-x-2">
        <bdi className="num whitespace-nowrap">
          {amount.text} {asset}
        </bdi>
        <span className="text-small font-medium text-muted">{RESULT_WORDS.zero}</span>
      </span>
    );
  }

  const gain = amount.sign === 'positive';
  const Arrow = gain ? ArrowUpIcon : ArrowDownIcon;
  const tone = gain ? 'text-up' : 'text-down';

  // Smaller than the last digit: the words come first and carry the sign ("a loss of less than 0.01 USDT"); a figure with a sign in front
  // of it would say a number that the result is not.
  if (amount.belowLastDigit) {
    return (
      <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 ${tone}`}>
        <Arrow className="size-[1em]" />
        <span className="text-small font-medium">
          {gain ? RESULT_WORDS.gainBelow : RESULT_WORDS.lossBelow}
        </span>
        <bdi className="num whitespace-nowrap">
          {amount.text} {asset}
        </bdi>
      </span>
    );
  }

  return (
    <span className={`inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 ${tone}`}>
      <Arrow className="size-[1em]" />
      <bdi className="num whitespace-nowrap">
        {gain ? '+' : MINUS_SIGN}
        {amount.text} {asset}
      </bdi>
      <span className="text-small font-medium">{gain ? RESULT_WORDS.gain : RESULT_WORDS.loss}</span>
    </span>
  );
};
