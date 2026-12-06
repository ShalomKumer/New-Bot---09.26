import { Link } from 'react-router';
import { textActionClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { ALREADY_RUNNING, ALREADY_RUNNING_LINK } from '../../trading/content.js';

/**
 * What stands where the orange button would be, on the page of a strategy the person already runs (docs/design/data-pages.md, "The strategy's
 * page and its history"): a note and the way to the bot's own page. No filled button - a second bot on the strategy cannot be started.
 */
export const AlreadyRunningNote = ({ connectionId }: { readonly connectionId: string }) => (
  <Alert tone="info">
    {ALREADY_RUNNING}{' '}
    <Link
      to={`/bots/${encodeURIComponent(connectionId)}`}
      className={textActionClassName('link', 'underline')}
    >
      {ALREADY_RUNNING_LINK}
    </Link>
  </Alert>
);
