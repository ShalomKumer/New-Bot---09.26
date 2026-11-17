import { Flag } from '../../../dna/ui/feedback/Flag.js';
import { AlertTriangleIcon, PlayerPauseIcon } from '../../../dna/icons/icons.js';
import { BOT_STATE_WORDS } from '../../../lib/bots/botWords.js';
import type { BotState } from '../../../lib/bots/botState.js';

/**
 * The state of a bot as a pill: an icon and a word, never colour alone (rule 8 of docs/design/home.md). Running is in order (the brand
 * green edge and the tick), off is a quiet fact (a thin edge and a pause), and anything that stops the bot against its owner's wish is
 * a problem (a thick red edge and a warning). A bot that trades nothing never reads "פעיל": `botStateOf` decides.
 */
export const BotStatePill = ({ state }: { readonly state: BotState }) => {
  const words = BOT_STATE_WORDS[state];

  if (state === 'running') return <Flag kind="ok">{words}</Flag>;
  if (state === 'off') {
    return (
      <Flag kind="quiet" icon={<PlayerPauseIcon />}>
        {words}
      </Flag>
    );
  }
  return (
    <Flag kind="problem" icon={<AlertTriangleIcon />}>
      {words}
    </Flag>
  );
};
