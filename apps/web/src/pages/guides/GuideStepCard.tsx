import { Fragment, useRef } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import type { GuideBlock, GuideStep } from '@app/shared';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { GuideBlockCard } from './GuideBlockCard.js';
import {
  ADD_IMAGE,
  ADD_PARAGRAPH,
  DELETE_STEP,
  MOVE_DOWN,
  MOVE_UP,
  STEP_FULL,
  UPLOADING,
  addImageLabel,
  deleteStepLabel,
  moveStepLabel,
  stepName,
  stepTitleLabel,
} from './guideContent.js';
import { ACCEPTED_TYPES } from './guideUpload.js';
import { altField, textField, titleField } from './guideProblems.js';
import type { DraftNotice } from './useGuideDraft.js';

interface GuideStepCardProps {
  readonly step: GuideStep;
  readonly stepNumber: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly imageUrl: (imageId: string) => string;
  readonly busy: boolean;
  /** This step's picture is being uploaded. */
  readonly uploading: boolean;
  /** What is wrong with a field of this step, by its key, once a save was refused for it. */
  readonly messages: ReadonlyMap<string, string>;
  /** The note that stands where an item was taken out of this step, or null. */
  readonly notice: DraftNotice | null;
  readonly onTitle: (title: string) => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly onBlock: (blockIndex: number, block: GuideBlock) => void;
  readonly onMoveBlock: (blockIndex: number, delta: -1 | 1) => void;
  readonly onRemoveBlock: (blockIndex: number) => void;
  readonly onAddParagraph: () => void;
  /** The file the person chose to add as a picture. */
  readonly onUpload: (file: File | undefined) => void;
}

/** The note that stands where something was taken out: what happened, and that nothing is saved yet. */
const NoticeRow = ({ text }: { readonly text: string }) => (
  <li className="rounded-field border border-dashed border-line-strong px-4 py-3 text-small text-muted">
    {text}
  </li>
);

/**
 * One step of the guide as a card (docs/design/trading.md, round 4): its number, the buttons that move or remove it, the box of its
 * title, its items as boxes, and the two buttons that add one. A step with the most items the API takes locks its adding and says why
 * beside the buttons, tied to them. Deleting a step or an item is not asked - nothing is saved until the save - and a note stands where
 * it was.
 */
export const GuideStepCard = ({
  step,
  stepNumber,
  isFirst,
  isLast,
  imageUrl,
  busy,
  uploading,
  messages,
  notice,
  onTitle,
  onMove,
  onRemove,
  onBlock,
  onMoveBlock,
  onRemoveBlock,
  onAddParagraph,
  onUpload,
}: GuideStepCardProps) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const full = step.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep;
  const reasonId = `step-full-${step.id}`;

  return (
    <Card as="section" aria-labelledby={`step-heading-${step.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`step-heading-${step.id}`}
          tabIndex={-1}
          data-guide-focus={`step:${step.id}`}
          className="text-section font-semibold outline-none"
        >
          {stepName(stepNumber)}
        </h2>
        <div className="-me-2.5 flex flex-wrap items-center">
          <TextButton
            aria-disabled={busy || isFirst || undefined}
            aria-label={moveStepLabel(stepNumber, true)}
            data-guide-focus={`step-move:up:${step.id}`}
            onClick={() => onMove(-1)}
          >
            {MOVE_UP}
          </TextButton>
          <TextButton
            aria-disabled={busy || isLast || undefined}
            aria-label={moveStepLabel(stepNumber, false)}
            data-guide-focus={`step-move:down:${step.id}`}
            onClick={() => onMove(1)}
          >
            {MOVE_DOWN}
          </TextButton>
          <TextButton
            tone="danger"
            aria-disabled={busy || undefined}
            aria-label={deleteStepLabel(stepNumber)}
            onClick={onRemove}
          >
            {DELETE_STEP}
          </TextButton>
        </div>
      </div>

      <Input
        label={stepTitleLabel(stepNumber)}
        value={step.title}
        error={messages.get(titleField(step.id))}
        readOnly={busy}
        data-guide-field={titleField(step.id)}
        data-guide-focus={`title:${step.id}`}
        onChange={(event) => onTitle(event.target.value)}
      />

      {(step.blocks.length > 0 || notice !== null) && (
        <ul role="list" className="flex flex-col gap-3">
          {step.blocks.map((block, blockIndex) => (
            <Fragment key={block.id}>
              {notice?.at === blockIndex && <NoticeRow text={notice.text} />}
              <GuideBlockCard
                block={block}
                stepNumber={stepNumber}
                itemNumber={blockIndex + 1}
                isFirst={blockIndex === 0}
                isLast={blockIndex === step.blocks.length - 1}
                imageUrl={imageUrl}
                busy={busy}
                message={messages.get(
                  block.type === 'paragraph' ? textField(block.id) : altField(block.id),
                )}
                onChange={(next) => onBlock(blockIndex, next)}
                onMove={(delta) => onMoveBlock(blockIndex, delta)}
                onRemove={() => onRemoveBlock(blockIndex)}
              />
            </Fragment>
          ))}
          {notice !== null && notice.at >= step.blocks.length && <NoticeRow text={notice.text} />}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={busy || full}
          aria-describedby={full ? reasonId : undefined}
          data-guide-focus={`add-block:${step.id}`}
          onClick={onAddParagraph}
        >
          {ADD_PARAGRAPH}
        </Button>
        <Button
          variant="outline"
          disabled={busy || full}
          loading={uploading}
          aria-label={addImageLabel(stepNumber)}
          aria-describedby={full ? reasonId : undefined}
          onClick={() => fileInput.current?.click()}
        >
          {uploading ? UPLOADING : ADD_IMAGE}
        </Button>
        {/* The picker, reached by the button above; it is not a control of its own. */}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file chosen twice must be heard again.
            event.target.value = '';
            onUpload(file);
          }}
        />
        {full && (
          <p id={reasonId} className="text-small text-muted">
            {STEP_FULL}
          </p>
        )}
      </div>
    </Card>
  );
};
