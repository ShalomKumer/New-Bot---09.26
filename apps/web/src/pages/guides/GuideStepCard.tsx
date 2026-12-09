import { Fragment, useRef, type ReactNode } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import type { GuideBlock, GuideStep } from '@app/shared';
import { Button } from '../../dna/ui/buttons/Button.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { GuideBlockCard } from './GuideBlockCard.js';
import {
  ADD_IMAGE,
  ADD_PARAGRAPH,
  OPEN_FOR_EDIT,
  STEP_FULL,
  UPLOADING,
  addImageLabel,
  stepName,
  stepTitleLabel,
} from './guideContent.js';
import { ACCEPTED_TYPES } from './guideUpload.js';
import { altField, textField, titleField } from './guideProblems.js';
import type { DraftNotice } from './useStepDraft.js';
import type { UploadTarget } from './useGuideUpload.js';

interface GuideStepCardProps {
  readonly step: GuideStep;
  readonly stepNumber: number;
  readonly imageUrl: (imageId: string) => string;
  readonly busy: boolean;
  /** Where the picture that is being sent will land, or null when none is. */
  readonly uploading: UploadTarget | null;
  /** What is wrong with a field of this step, by its key, once a save was refused for it. */
  readonly messages: ReadonlyMap<string, string>;
  /** The note that stands where an item was taken out of this step, or null. */
  readonly notice: DraftNotice | null;
  readonly onTitle: (title: string) => void;
  readonly onBlock: (blockIndex: number, block: GuideBlock) => void;
  readonly onMoveBlock: (blockIndex: number, delta: -1 | 1) => void;
  readonly onRemoveBlock: (blockIndex: number) => void;
  readonly onAddParagraph: () => void;
  /** A picture was chosen: it is to land right after the item `afterBlockId`, or at the end of the step when that is null. */
  readonly onAddImage: (afterBlockId: string | null, file: File | undefined) => void;
  /** The summary of what is missing, the error, and the step's own save and cancel: the editor's, since they need its state. */
  readonly children: ReactNode;
}

/** The note that stands where an item was taken out: what happened, and that nothing is saved yet. */
const NoticeRow = ({ text }: { readonly text: string }) => (
  <li className="rounded-field border border-dashed border-line-strong px-4 py-3 text-small text-muted">
    {text}
  </li>
);

/**
 * The step that is open for editing, as a card (docs/design/trading.md, round 4, "The guide editor"): its number, the box of its title
 * first, its items as boxes, the two buttons that add one at the end, and - below, as `children` - its own save and cancel. A step with
 * the most items the API takes locks all adding and says why beside the buttons, tied to every button that adds (the one at the end and
 * the one beside each item). One hidden picker serves them all: the button that was pressed says where the picture will land.
 */
export const GuideStepCard = ({
  step,
  stepNumber,
  imageUrl,
  busy,
  uploading,
  messages,
  notice,
  onTitle,
  onBlock,
  onMoveBlock,
  onRemoveBlock,
  onAddParagraph,
  onAddImage,
  children,
}: GuideStepCardProps) => {
  const fileInput = useRef<HTMLInputElement>(null);
  // The item the picture will follow: set by the button that opened the picker, null for the button at the end of the step.
  const landing = useRef<string | null>(null);
  const full = step.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep;
  const reasonId = `step-full-${step.id}`;
  const uploadingHere = uploading !== null && uploading.stepId === step.id;

  /** Opens the picker for a picture that follows the item `afterBlockId` (the end of the step when null). */
  const choosePicture = (afterBlockId: string | null) => {
    if (busy || full) return;
    landing.current = afterBlockId;
    fileInput.current?.click();
  };

  return (
    <Card role="group" aria-labelledby={`step-heading-${step.id}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id={`step-heading-${step.id}`}
          tabIndex={-1}
          data-guide-focus={`step:${step.id}`}
          className="text-section font-semibold outline-none"
        >
          {stepName(stepNumber)}
        </h2>
        <span className="text-small text-muted">{OPEN_FOR_EDIT}</span>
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
                full={full}
                fullReasonId={reasonId}
                uploadingAfter={uploadingHere && uploading.afterBlockId === block.id}
                message={messages.get(
                  block.type === 'paragraph' ? textField(block.id) : altField(block.id),
                )}
                onChange={(next) => onBlock(blockIndex, next)}
                onMove={(delta) => onMoveBlock(blockIndex, delta)}
                onRemove={() => onRemoveBlock(blockIndex)}
                onAddImage={() => choosePicture(block.id)}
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
          loading={uploadingHere && uploading.afterBlockId === null}
          aria-label={addImageLabel(stepNumber)}
          aria-describedby={full ? reasonId : undefined}
          onClick={() => choosePicture(null)}
        >
          {uploadingHere && uploading.afterBlockId === null ? UPLOADING : ADD_IMAGE}
        </Button>
        {/* The picker, reached by the buttons that add a picture; it is not a control of its own. */}
        <input
          ref={fileInput}
          type="file"
          accept={ACCEPTED_TYPES.join(',')}
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            const after = landing.current;
            landing.current = null;
            // The same file chosen twice must be heard again.
            event.target.value = '';
            onAddImage(after, file);
          }}
        />
        {full && (
          <p id={reasonId} className="text-small text-muted">
            {STEP_FULL}
          </p>
        )}
      </div>

      {children}
    </Card>
  );
};
