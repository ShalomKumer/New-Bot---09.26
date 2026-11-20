import type { BotStatus } from '@app/shared';
import { PencilIcon, PlayerPauseIcon, XIcon } from '../../dna/icons/icons.js';
import { Flag } from '../../dna/ui/feedback/Flag.js';
import { BOT_STATUS_LABELS } from './statusDisplay.js';

/** How the operator sees a strategy's state: the words with an icon of their own, and an edge only for "פעילה" (in order). */
export const StrategyStatusFlag = ({ status }: { readonly status: BotStatus }) => {
  const label = BOT_STATUS_LABELS[status];
  if (status === 'active') return <Flag kind="ok">{label}</Flag>;
  const icon =
    status === 'draft' ? <PencilIcon /> : status === 'paused' ? <PlayerPauseIcon /> : <XIcon />;
  return (
    <Flag kind="quiet" icon={icon}>
      {label}
    </Flag>
  );
};
