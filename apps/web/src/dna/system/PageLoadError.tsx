import { useRef } from 'react';
import { Link } from 'react-router';
import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { loadErrorView } from '../../lib/loadError.js';
import { OrPeek } from '../character/OrPeek.js';
import { OR_ROOM } from '../character/orRoom.js';
import { AlertTriangleIcon } from '../icons/icons.js';
import { Alert } from '../ui/feedback/Alert.js';
import { Button } from '../ui/buttons/Button.js';
import { buttonClassName } from '../ui/buttons/buttonStyles.js';
import { Card } from '../ui/surfaces/Card.js';
import { QuietLinks } from './QuietLinks.js';

export interface PageLoadErrorProps {
  /** Whatever the load threw: the words are chosen by its code, never taken from it. */
  readonly error: unknown;
  /** Tries the load again. Without it there is no "נסו שוב", whatever the error. */
  readonly onRetry?: () => void;
  /**
   * Or, sad and sinking a little, over the card. Off unless the page asks for it: the character is never in the operator's area and
   * never inside a page of money, law or risk (docs/design.md, "The serious zone"), so the page that may have it says so.
   */
  readonly character?: boolean;
}

/**
 * A page whose data did not load: the page keeps its own title above, and under it comes this card with the plain alert (a warning and
 * the words of the error's code) and the way on (docs/design/system-pages.md, round 2, and rules 3 and 4). "נסו שוב" is offered only
 * where a second try can succeed - never after too many requests or a lock, where a try that comes at once counts and lengthens the
 * wait. It is then the one orange button and the way home is a plain link; without it the way home is the button.
 *
 * The button that was pressed leaves with the card when the page loads again, so the focus goes to the page's own heading, which stays
 * (iron rule A3: focus is never lost).
 */
export const PageLoadError = ({ error, onRetry, character = false }: PageLoadErrorProps) => {
  const card = useRef<HTMLDivElement>(null);
  const { message, canRetry } = loadErrorView(error);
  const retry = canRetry && onRetry !== undefined ? onRetry : undefined;

  return (
    <div className={`mx-auto w-full max-w-md ${character ? OR_ROOM : ''}`.trim()}>
      <Card ref={card} className="relative">
        {character && <OrPeek scope={card} mood="sad" />}
        <Alert tone="error" icon={AlertTriangleIcon}>
          {message}
        </Alert>
        {retry === undefined ? (
          <Link to="/" className={buttonClassName('primary', 'w-full')}>
            לדף הבית
          </Link>
        ) : (
          <>
            <Button
              className="w-full"
              onClick={() => {
                retry();
                focusPageHeading();
              }}
            >
              נסו שוב
            </Button>
            <QuietLinks links={[{ to: '/', label: 'לדף הבית' }]} />
          </>
        )}
      </Card>
    </div>
  );
};
