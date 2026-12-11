import { AMOUNT_HIDDEN } from '../../lib/money/amountWords.js';

export interface HiddenAmountProps {
  /** The coin the amount is in: it stays, because it says which coin and gives nothing away about how much. */
  readonly asset: string;
}

/**
 * An amount that the person asked the site to hide (the eye button of the bar): the same place, dots of a fixed length and its coin. The figure
 * is NOT in the page - not behind a style, not in the text a screen reader reads or a person copies - because the dots are the same for every
 * value and the words "סכום מוסתר" are what a screen reader says. Nothing about the size of the amount shows, and nothing of a gain or a loss.
 */
export const HiddenAmount = ({ asset }: HiddenAmountProps) => (
  <span>
    <bdi className="num whitespace-nowrap">
      <span aria-hidden="true">•••••</span> {asset}
    </bdi>
    <span className="sr-only">{AMOUNT_HIDDEN}</span>
  </span>
);
