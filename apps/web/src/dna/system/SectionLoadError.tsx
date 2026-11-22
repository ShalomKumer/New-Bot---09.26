import { loadErrorView } from '../../lib/loadError.js';
import { Alert } from '../ui/feedback/Alert.js';
import { TextButton } from '../ui/buttons/TextButton.js';

export interface SectionLoadErrorProps {
  /** Whatever the load threw: the words are chosen by its code, never taken from it. */
  readonly error: unknown;
  /** Tries the load again. Without it there is no "נסו שוב", whatever the error. */
  readonly onRetry?: () => void;
}

/**
 * A part of a page that did not load while the rest did (a list of devices, a table): the plain alert of the sign-in pages and a text
 * "נסו שוב" under it, no character and no card of its own (docs/design/system-pages.md, rule 6). The retry is offered only where a
 * second try can succeed (rule 4).
 *
 * No page uses it since 2026-11-22: the control panel's bots show the card with Or like every page that did not load (`LoadErrorCard`).
 * It goes with the old look in the clean-up (docs/design/foundations.md, branch 13).
 */
export const SectionLoadError = ({ error, onRetry }: SectionLoadErrorProps) => {
  const { message, canRetry } = loadErrorView(error);

  return (
    <div className="flex flex-col items-start gap-1">
      <Alert tone="error">{message}</Alert>
      {canRetry && onRetry !== undefined && <TextButton onClick={onRetry}>נסו שוב</TextButton>}
    </div>
  );
};
