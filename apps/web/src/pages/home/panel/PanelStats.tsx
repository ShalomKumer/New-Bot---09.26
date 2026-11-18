import type { ReactNode } from 'react';
import {
  AlertTriangleIcon,
  CheckIcon,
  PlayerPauseIcon,
  RobotIcon,
} from '../../../dna/icons/icons.js';
import { Num } from '../../../dna/ui/Num.js';
import { PANEL_STAT_LABELS, PANEL_STATS_LABEL } from '../../../home/panelContent.js';
import type { PanelCounts } from './panelCounts.js';

interface StatProps {
  readonly label: string;
  readonly count: number;
  readonly icon?: ReactNode;
  /** A count of something that needs attention: its card gets the red edge and the warning only while the count is above zero. */
  readonly needsAttention?: boolean;
}

/**
 * One small card: a label with its icon and the count under it. A count of something that needs attention gets the red edge and the
 * warning icon only while it is above zero, so a card that says "0" is as quiet as the others.
 */
const Stat = ({ label, count, icon, needsAttention = false }: StatProps) => {
  const raised = needsAttention && count > 0;

  return (
    <li
      className={`flex min-w-0 flex-col gap-2 rounded-card bg-surface px-4 py-3.5 shadow-(--sh-card) ${
        raised ? 'border-[1.5px] border-down' : 'border border-line'
      }`}
    >
      <p className="flex items-center gap-1.5 text-small text-muted">
        {raised ? <AlertTriangleIcon className="size-[1.1em] text-down" /> : icon}
        <span>{label}</span>
      </p>
      {/* The numbers are Rubik, left to right and tabular; Suez One is for large headings only (rule 9 of docs/design/home.md). */}
      <p className="text-title leading-none font-semibold">
        <Num>{count}</Num>
      </p>
    </li>
  );
};

/**
 * One row of four small cards: how many bots, how many run, how many do not, how many need attention - counts of the person's own
 * bots from their real state, never money (rules 1 and 4 of docs/design/home.md). Two by two on a phone, four in a row from 720 px.
 */
export const PanelStats = ({ counts }: { readonly counts: PanelCounts }) => (
  <ul
    role="list"
    aria-label={PANEL_STATS_LABEL}
    className="grid grid-cols-2 gap-3 min-[720px]:grid-cols-4"
  >
    <Stat
      label={PANEL_STAT_LABELS.total}
      count={counts.total}
      icon={<RobotIcon className="size-[1.1em]" />}
    />
    <Stat
      label={PANEL_STAT_LABELS.running}
      count={counts.running}
      icon={<CheckIcon className="size-[1.1em]" />}
    />
    <Stat
      label={PANEL_STAT_LABELS.idle}
      count={counts.idle}
      icon={<PlayerPauseIcon className="size-[1.1em]" />}
    />
    <Stat label={PANEL_STAT_LABELS.attention} count={counts.attention} needsAttention />
  </ul>
);
