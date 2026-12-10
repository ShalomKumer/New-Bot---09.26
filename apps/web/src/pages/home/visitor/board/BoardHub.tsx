import { ChartCandleIcon } from '../../../../dna/icons/icons.js';
import { SITE_NAME } from '../../../../lib/site.js';
import { placeStyle } from './BoardTile.js';
import type { Box } from './boardLayout.js';

/**
 * The site in the middle of the board: a round brand-coloured mark and the site's name. The mark is the chart icon, not Or: the
 * character never stands in a picture about orders (docs/design.md, "Where it never appears"). `small` is the tall drawing's size.
 */
export const BoardHub = ({
  box,
  small = false,
}: {
  readonly box: Box;
  readonly small?: boolean;
}) => (
  <div
    data-board-hub=""
    style={placeStyle(box)}
    className={`absolute flex flex-col items-center justify-center rounded-dialog border-[1.5px] border-line-strong bg-surface shadow-(--sh-dialog) ${
      small ? 'gap-2' : 'gap-3'
    }`}
  >
    <span
      className={`flex items-center justify-center rounded-full bg-brand text-on-brand ${
        small ? 'size-16' : 'size-24'
      }`}
    >
      <ChartCandleIcon className={small ? 'size-9' : 'size-12'} />
    </span>
    <span className={`font-semibold ${small ? 'text-label' : 'text-lead'}`}>{SITE_NAME}</span>
  </div>
);
