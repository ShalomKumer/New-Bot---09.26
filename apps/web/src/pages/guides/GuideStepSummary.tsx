import type { GuideStep } from '@app/shared';
import { PencilIcon } from '../../dna/icons/icons.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import {
  DELETE_STEP,
  EDIT_STEP,
  MOVE_DOWN,
  MOVE_UP,
  closedStepName,
  deleteStepLabel,
  editStepLabel,
  moveStepLabel,
  stepCountsLine,
} from './guideContent.js';
import { countBlocks } from './guideDraft.js';

interface GuideStepSummaryProps {
  readonly step: GuideStep;
  readonly stepNumber: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  /** Another step is open for editing: this one waits, for the reason the id names. */
  readonly locked: boolean;
  /** The element that says why the step waits, tied to its buttons with `aria-describedby`. */
  readonly lockReasonId: string;
  /** A write is in flight: nothing moves. */
  readonly busy: boolean;
  readonly onEdit: () => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onDelete: () => void;
}

/**
 * A step that is closed, in the list of the editor (docs/design/trading.md, round 4): its number and title, a line that counts what it
 * holds, the outline button that opens it for editing, and the words that move or delete it - a move and a deletion are saved at once.
 * While another step is open, or a write is in flight, every button waits (`aria-disabled`, never `disabled`, so the focus is not lost).
 */
export const GuideStepSummary = ({
  step,
  stepNumber,
  isFirst,
  isLast,
  locked,
  lockReasonId,
  busy,
  onEdit,
  onMove,
  onDelete,
}: GuideStepSummaryProps) => {
  const { paragraphs, images } = countBlocks(step);
  const waiting = locked || busy;
  const reason = locked ? lockReasonId : undefined;

  return (
    <Card role="group" aria-labelledby={`step-heading-${step.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`step-heading-${step.id}`}
          tabIndex={-1}
          data-guide-focus={`step:${step.id}`}
          className="text-section font-semibold outline-none"
        >
          {closedStepName(stepNumber, step.title)}
        </h2>
        <div className="-me-2.5 flex flex-wrap items-center gap-1">
          <Button
            variant="outline"
            disabled={waiting}
            aria-label={editStepLabel(stepNumber)}
            aria-describedby={reason}
            data-guide-focus={`edit-step:${step.id}`}
            onClick={onEdit}
          >
            <PencilIcon />
            {EDIT_STEP}
          </Button>
          <TextButton
            aria-disabled={waiting || isFirst || undefined}
            aria-describedby={reason}
            aria-label={moveStepLabel(stepNumber, true)}
            data-guide-focus={`step-move:up:${step.id}`}
            onClick={() => onMove(-1)}
          >
            {MOVE_UP}
          </TextButton>
          <TextButton
            aria-disabled={waiting || isLast || undefined}
            aria-describedby={reason}
            aria-label={moveStepLabel(stepNumber, false)}
            data-guide-focus={`step-move:down:${step.id}`}
            onClick={() => onMove(1)}
          >
            {MOVE_DOWN}
          </TextButton>
          <TextButton
            tone="danger"
            aria-disabled={waiting || undefined}
            aria-describedby={reason}
            aria-label={deleteStepLabel(stepNumber)}
            onClick={onDelete}
          >
            {DELETE_STEP}
          </TextButton>
        </div>
      </div>
      <p className="text-small text-muted">{stepCountsLine(paragraphs, images)}</p>
    </Card>
  );
};
