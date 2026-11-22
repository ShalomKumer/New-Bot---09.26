import { focusPageHeading } from '../../lib/focusPageHeading.js';
import { LoadErrorCard } from './LoadErrorCard.js';

export interface PageLoadErrorProps {
  /** Whatever the load threw: the words are chosen by its code, never taken from it. */
  readonly error: unknown;
  /** Tries the load again. Without it there is no "נסו שוב", whatever the error. */
  readonly onRetry?: () => void;
  /** The page has an orange button of its own, so nothing in the card is orange (`LoadErrorCard`). */
  readonly quiet?: boolean;
}

/**
 * A page whose data did not load: the page keeps its own title above, and under it comes the card with Or, the plain alert and the way on
 * (`LoadErrorCard`, docs/design/system-pages.md). The button that was pressed leaves with the card when the page loads again, so the focus
 * goes to the page's own heading, which stays (iron rule A3: focus is never lost).
 */
export const PageLoadError = ({ error, onRetry, quiet = false }: PageLoadErrorProps) => (
  <LoadErrorCard
    error={error}
    quiet={quiet}
    onRetry={
      onRetry === undefined
        ? undefined
        : () => {
            onRetry();
            focusPageHeading();
          }
    }
  />
);
