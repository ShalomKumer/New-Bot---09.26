import type { ReactNode } from 'react';
import {
  AlertTriangleIcon,
  CheckIcon,
  PlayerPauseIcon,
  RobotIcon,
} from '../../../dna/icons/icons.js';
import { Num } from '../../../dna/ui/Num.js';
import { CARD_HEADING } from '../../../dna/ui/headingStyles.js';
import { PANEL_STAT_LABELS, STATUS_HEADING } from '../../../home/panelContent.js';
import type { PanelCounts } from './panelCounts.js';

/** One tile: a label with its icon and the count under it; the count of what needs attention gets the red edge and the warning only above zero. */
const Tile = ({
  label,
  count,
  icon,
  needsAttention = false,
}: {
  readonly label: string;
  readonly count: number;
  readonly icon?: ReactNode;
  readonly needsAttention?: boolean;
}) => {
  const raised = needsAttention && count > 0;
  return (
    <li
      className={`flex min-w-0 flex-col gap-1.5 rounded-alert bg-surface-2 px-3.5 py-3 ${
        raised ? 'border-[1.5px] border-down' : 'border border-transparent'
      }`}
    >
      <p className="flex items-center gap-1.5 text-small text-muted">
        {raised ? <AlertTriangleIcon className="size-[1.1em] text-down" /> : icon}
        <span>{label}</span>
      </p>
      <p className="text-title leading-none font-semibold">
        <Num>{count}</Num>
      </p>
    </li>
  );
};

/**
 * The state of the person's bots as ONE card of four tiles: how many bots, how many run, how many do not, how many need attention - counts of
 * their own bots on the real exchange, never money (rules 1 and 4 of docs/design/home.md). It replaces the row of four cards.
 */
export const BotStatusCard = ({ counts }: { readonly counts: PanelCounts }) => (
  <section
    aria-labelledby="home-status"
    className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface px-5 py-4 shadow-(--sh-card)"
  >
    <h3 id="home-status" className={CARD_HEADING}>
      {STATUS_HEADING}
    </h3>
    <ul role="list" className="grid grid-cols-2 gap-3">
      <Tile
        label={PANEL_STAT_LABELS.total}
        count={counts.total}
        icon={<RobotIcon className="size-[1.1em]" />}
      />
      <Tile
        label={PANEL_STAT_LABELS.running}
        count={counts.running}
        icon={<CheckIcon className="size-[1.1em]" />}
      />
      <Tile
        label={PANEL_STAT_LABELS.idle}
        count={counts.idle}
        icon={<PlayerPauseIcon className="size-[1.1em]" />}
      />
      <Tile label={PANEL_STAT_LABELS.attention} count={counts.attention} needsAttention />
    </ul>
  </section>
);
