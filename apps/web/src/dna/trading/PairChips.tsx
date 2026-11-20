import { EXCHANGE_NAMES } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { ReactNode } from 'react';
import { BuildingBankIcon, ChartCandleIcon, ClockIcon } from '../icons/icons.js';
import { Num } from '../ui/Num.js';

export interface PairChipsProps {
  /** The pair, as the exchange names it ("BTCUSDT"). */
  readonly symbol: string;
  /** The time frame, in TradingView's format ("4h"). */
  readonly timeframe: string;
  /** The exchanges the strategy runs on: a chip each. */
  readonly exchanges: readonly ExchangeId[];
  /** What the list is called for a screen reader. */
  readonly label: string;
}

const Chip = ({ icon, children }: { readonly icon: ReactNode; readonly children: ReactNode }) => (
  <li className="inline-flex min-h-7 items-center gap-1.5 rounded-field border border-line bg-surface-2 px-2.5 py-0.5 text-small font-medium">
    <span aria-hidden="true" className="inline-flex text-muted">
      {icon}
    </span>
    {children}
  </li>
);

/**
 * What a strategy trades, as small chips (docs/design/trading.md, round 1): the pair, the time frame and the exchange. Each has an
 * icon that is not read; the words are. The pair and the time frame are numbers in Hebrew text, so they are set left to right.
 */
export const PairChips = ({ symbol, timeframe, exchanges, label }: PairChipsProps) => (
  <ul role="list" aria-label={label} className="flex flex-wrap gap-x-2 gap-y-1.5">
    <Chip icon={<ChartCandleIcon />}>
      <Num>{symbol}</Num>
    </Chip>
    <Chip icon={<ClockIcon />}>
      <Num>{timeframe}</Num>
    </Chip>
    {exchanges.map((exchange) => (
      <Chip key={exchange} icon={<BuildingBankIcon />}>
        <bdi>{EXCHANGE_NAMES[exchange]}</bdi>
      </Chip>
    ))}
  </ul>
);
