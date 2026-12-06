import { Button } from '../../../dna/ui/buttons/Button.js';
import { Alert } from '../../../dna/ui/feedback/Alert.js';
import { loadErrorView } from '../../../lib/loadError.js';

export interface HistoryLoadErrorProps {
  /** Whatever the load threw: the words are chosen by its code, never taken from it (S4). */
  readonly error: unknown;
  readonly onRetry: () => void;
}

/**
 * The history could not be read. A plain alert and a quiet button, with no character: the page is one of risk, and the character never stands
 * beside risk (docs/design.md, "The serious zone"), and its one filled button is the way to start. "נסו שוב" is offered only where a second try
 * can succeed (never after too many requests).
 */
export const HistoryLoadError = ({ error, onRetry }: HistoryLoadErrorProps) => {
  const { message, canRetry } = loadErrorView(error);

  return (
    <div className="flex flex-col items-start gap-3">
      <Alert tone="error">{message}</Alert>
      {canRetry && (
        <Button variant="outline" onClick={onRetry}>
          נסו שוב
        </Button>
      )}
    </div>
  );
};
