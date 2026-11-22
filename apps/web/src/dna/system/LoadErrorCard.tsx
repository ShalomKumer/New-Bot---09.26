import { useRef } from 'react';
import { Link } from 'react-router';
import { loadErrorView } from '../../lib/loadError.js';
import { OrPeek } from '../character/OrPeek.js';
import { OR_ROOM } from '../character/orRoom.js';
import { AlertTriangleIcon } from '../icons/icons.js';
import { Alert } from '../ui/feedback/Alert.js';
import { Button } from '../ui/buttons/Button.js';
import { buttonClassName } from '../ui/buttons/buttonStyles.js';
import { Card } from '../ui/surfaces/Card.js';
import { QuietLinks } from './QuietLinks.js';

export interface LoadErrorCardProps {
  /** Whatever the load threw: the words are chosen by its code, never taken from it. */
  readonly error: unknown;
  /** Tries the load again, and is the caller's to do whatever else a retry needs (where focus goes). Without it there is no "נסו שוב", whatever the error. */
  readonly onRetry?: (() => void) | undefined;
  /** "לדף הבית" under the retry, or as the card's one button when there is none. Off on the home page itself, where it would lead nowhere. */
  readonly withHomeLink?: boolean;
  /** The page has an orange button of its own (a note's, an operator's tool): nothing in the card is orange, because a screen has one (rule 1 of docs/design/system-pages.md). */
  readonly quiet?: boolean;
}

/**
 * The card of something that did not load, with Or, sad and sinking a little, over it (docs/design/system-pages.md, round 2, and the
 * decision of 2026-11-22): the plain alert (a warning and the words of the error's code) and the way on. It is centred on the page, in
 * every page that uses it, and the character is in EVERY one of them - the trading pages, the operator's and the control panel too: what
 * the page would have shown did not arrive, so no figure, risk or operator's data stands beside her (docs/design.md, "The serious zone").
 * "נסו שוב" is offered only where a second try can succeed - never after too many requests or a lock, where a try that comes at once
 * counts and lengthens the wait. It is then the one orange button and the way home a plain link; without it the way home is the button.
 *
 * It does not move focus: the button that was pressed leaves with the card, so the page decides where focus goes (iron rule A3) -
 * `PageLoadError` for a whole page, the control panel for its section. `data-load-error` lets the page's column open up around it.
 */
export const LoadErrorCard = ({
  error,
  onRetry,
  withHomeLink = true,
  quiet = false,
}: LoadErrorCardProps) => {
  const card = useRef<HTMLDivElement>(null);
  const { message, canRetry } = loadErrorView(error);
  const retry = canRetry && onRetry !== undefined ? onRetry : undefined;
  const tone = quiet ? 'outline' : 'primary';

  return (
    <div data-load-error className={`mx-auto w-full max-w-md ${OR_ROOM}`}>
      <Card ref={card} className="relative">
        <OrPeek scope={card} mood="sad" />
        <Alert tone="error" icon={AlertTriangleIcon}>
          {message}
        </Alert>
        {retry === undefined ? (
          withHomeLink && (
            <Link to="/" className={buttonClassName(tone, 'w-full')}>
              לדף הבית
            </Link>
          )
        ) : (
          <>
            <Button variant={tone} className="w-full" onClick={retry}>
              נסו שוב
            </Button>
            {withHomeLink && <QuietLinks links={[{ to: '/', label: 'לדף הבית' }]} />}
          </>
        )}
      </Card>
    </div>
  );
};
