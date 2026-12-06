import { Link } from 'react-router';
import { buttonClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { START_TRADING } from '../../trading/content.js';
import { AlreadyRunningNote } from './AlreadyRunningNote.js';
import { useRunningBot } from './useRunningBot.js';

/**
 * The end of an active strategy's page: the one orange button, or, for a person who already runs the strategy, a note with the way to their
 * bot and no button. While the person's bots are being read neither is drawn, so the button never appears and is then swapped for the note;
 * a list that cannot be read leaves the button (`useRunningBot` fails open).
 */
export const StartTradingBlock = ({ strategyId }: { readonly strategyId: string }) => {
  const running = useRunningBot(strategyId);

  if (running.status === 'loading') return null;
  if (running.status === 'running')
    return <AlreadyRunningNote connectionId={running.connectionId} />;
  return (
    <Link
      to={`/strategies/${strategyId}/start`}
      className={buttonClassName('primary', 'w-full sm:w-auto sm:self-start sm:px-12')}
    >
      {START_TRADING}
    </Link>
  );
};
