import { ChartCandleIcon } from '../icons/icons.js';

/**
 * The tile that stands for a strategy in a row (docs/design/trading.md, round 1): a candle on a soft square. It carries no meaning of
 * its own - the name beside it does - so a screen reader skips it. A strategy has no picture (the field was removed, iron rule L7).
 */
export const StrategyTile = () => (
  <span
    aria-hidden="true"
    className="grid size-12 shrink-0 place-items-center rounded-sticker bg-surface-2 text-brand"
  >
    <ChartCandleIcon className="size-6.5" />
  </span>
);
