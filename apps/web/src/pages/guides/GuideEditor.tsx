import { Fragment } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import { ErrorSummary } from '../../dna/form/ErrorSummary.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { ConfirmDialog } from '../../dna/ui/dialog/ConfirmDialog.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { GuideStepCard } from './GuideStepCard.js';
import {
  ADD_STEP,
  CANCEL,
  GUIDE_FULL,
  LEAVE_BODY,
  LEAVE_CANCEL,
  LEAVE_CONFIRM,
  LEAVE_TITLE,
  NO_STEPS,
  RELOAD_LATEST,
  SAVE_GUIDE,
  SHARED_NOTE,
  SUMMARY_TITLE,
} from './guideContent.js';
import { messagesOf } from './guideProblems.js';
import { useGuideEditor, type GuideEditorProps } from './useGuideEditor.js';

/** The note that stands where a step was taken out: what happened, and that nothing is saved yet. */
const StepNotice = ({ text }: { readonly text: string }) => (
  <li className="rounded-field border border-dashed border-line-strong px-4 py-3 text-small text-muted">
    {text}
  </li>
);

/**
 * The editor of one exchange's connection guide (docs/design/trading.md, round 4): steps as cards, items as boxes inside them, and nothing
 * saved until "שמירת המדריך", the one filled button. A save that is refused for what is missing marks each field in place and ends in a
 * list of links to them. Leaving with changes that are not saved - by the page's own cancel, the header or Back - opens the shared
 * dialog, "להמשיך לערוך" first and focused; a draft that was saved, or has no changes, goes without asking.
 */
export const GuideEditor = (props: GuideEditorProps) => {
  const { onCancel, onReload } = props;
  const {
    rootRef,
    steps,
    notice,
    client,
    summaryRef,
    problems,
    error,
    conflict,
    saving,
    uploadingStep,
    busy,
    jumpTo,
    handleUpload,
    handleSave,
    asking,
    stay,
    leave,
    setTitle,
    setBlock,
    addStep,
    removeStep,
    moveStep,
    addParagraph,
    removeBlock,
    moveBlock,
  } = useGuideEditor(props);
  const messages = messagesOf(problems);
  const full = steps.length >= GUIDE_LIMITS.maxSteps;

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      <Alert tone="info">{SHARED_NOTE}</Alert>

      {steps.length === 0 && notice === null && <p className="text-muted">{NO_STEPS}</p>}

      <ol role="list" className="flex flex-col gap-6">
        {steps.map((step, index) => (
          <Fragment key={step.id}>
            {notice?.scope === 'steps' && notice.at === index && <StepNotice text={notice.text} />}
            <li>
              <GuideStepCard
                step={step}
                stepNumber={index + 1}
                isFirst={index === 0}
                isLast={index === steps.length - 1}
                imageUrl={client.guideImageUrl}
                busy={busy}
                uploading={uploadingStep === step.id}
                messages={messages}
                notice={notice?.scope === step.id ? notice : null}
                onTitle={(title) => setTitle(index, title)}
                onMove={(delta) => moveStep(index, delta)}
                onRemove={() => removeStep(index)}
                onBlock={(blockIndex, block) => setBlock(index, blockIndex, block)}
                onMoveBlock={(blockIndex, delta) => moveBlock(index, blockIndex, delta)}
                onRemoveBlock={(blockIndex) => removeBlock(index, blockIndex)}
                onAddParagraph={() => addParagraph(index)}
                onUpload={(file) => void handleUpload(index, file)}
              />
            </li>
          </Fragment>
        ))}
        {notice?.scope === 'steps' && notice.at >= steps.length && (
          <StepNotice text={notice.text} />
        )}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={busy || full}
          aria-describedby={full ? 'guide-full' : undefined}
          data-guide-focus="add-step"
          onClick={addStep}
        >
          {ADD_STEP}
        </Button>
        {full && (
          <p id="guide-full" className="text-small text-muted">
            {GUIDE_FULL}
          </p>
        )}
      </div>

      {problems.length > 0 && (
        <ErrorSummary
          title={SUMMARY_TITLE}
          items={problems.map((problem) => ({ field: problem.field, text: problem.summary }))}
          onJump={jumpTo}
          headingRef={summaryRef}
        />
      )}
      {error !== null && <Alert tone="error">{error}</Alert>}
      {conflict && (
        <div>
          <Button variant="outline" onClick={onReload}>
            {RELOAD_LATEST}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Button
          loading={saving}
          disabled={uploadingStep !== null}
          onClick={() => void handleSave()}
        >
          {SAVE_GUIDE}
        </Button>
        <TextButton aria-disabled={saving || undefined} onClick={onCancel}>
          {CANCEL}
        </TextButton>
      </div>

      <ConfirmDialog
        open={asking}
        title={LEAVE_TITLE}
        tone="careful"
        confirmLabel={LEAVE_CONFIRM}
        cancelLabel={LEAVE_CANCEL}
        onConfirm={leave}
        onCancel={stay}
      >
        <p>{LEAVE_BODY}</p>
      </ConfirmDialog>
    </div>
  );
};
