import { Fragment } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import { ErrorSummary } from '../../dna/form/ErrorSummary.js';
import { Button } from '../../dna/ui/buttons/Button.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { ConfirmDialog } from '../../dna/ui/dialog/ConfirmDialog.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { GuideStepCard } from './GuideStepCard.js';
import { GuideStepSummary } from './GuideStepSummary.js';
import {
  ADD_STEP,
  CANCEL,
  CLOSED_INTRO,
  DELETE_STEP,
  DELETE_STEP_BODY,
  GUIDE_FULL,
  LEAVE_BODY,
  LEAVE_CANCEL,
  LEAVE_CONFIRM,
  LEAVE_TITLE,
  NO_STEPS,
  RELOAD_LATEST,
  SAVE_STEP,
  SHARED_NOTE,
  SUMMARY_TITLE,
  deleteStepTitle,
  openStepIntro,
} from './guideContent.js';
import { messagesOf } from './guideProblems.js';
import { useGuideEditor, type GuideEditorProps, type StepNotice } from './useGuideEditor.js';

/** The note that stands where a step was deleted: what happened. */
const StepNoticeRow = ({ notice }: { readonly notice: StepNotice }) => (
  <li className="rounded-field border border-dashed border-line-strong px-4 py-3 text-small text-muted">
    {notice.text}
  </li>
);

/**
 * The editor of one exchange's connection guide, one step at a time (docs/design/trading.md, round 4): the steps are closed cards with
 * their title and what they hold, ONE opens for editing with its own save - "שמירת השלב", the one filled button - and the others wait,
 * the reason written above them. A move and a deletion of a step are saved at once (a deletion is asked about first). A save that is
 * refused for what is missing marks each field in place and ends in a list of links to them. Leaving with changes that are not saved - by
 * the cancel of the step, the header or Back - opens the shared dialog, "להמשיך לערוך" first and focused; a step that was saved, or
 * has no changes, goes without asking. With `onlyStepId` the page is one step's own: only that step, open, and it leaves when it is done.
 */
export const GuideEditor = (props: GuideEditorProps) => {
  const { onReload, onlyStepId } = props;
  // The refs are taken out of the object first: a ref read from a bag of values is not known to the linter as a ref.
  const { rootRef, summaryRef, ...editor } = useGuideEditor(props);
  const { steps, draft, openId, busy, uploading, conflict, writing, error } = editor;
  const messages = messagesOf(editor.problems);
  const single = onlyStepId !== undefined;
  const full = steps.length >= GUIDE_LIMITS.maxSteps;
  const deleting = steps.findIndex((step) => step.id === editor.deleting);

  /** What a failed write says, and the way to the guide as it is now; stands by the save of the open step, or under the list. */
  const writeError = (
    <>
      {error !== null && (
        // After a conflict the save is held, and this is the reason, tied to the button.
        <div id={conflict ? 'guide-conflict-note' : undefined}>
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      {conflict && (
        <div>
          <Button variant="outline" onClick={onReload}>
            {RELOAD_LATEST}
          </Button>
        </div>
      )}
    </>
  );

  /** The open step, as a card with its own summary of what is missing, its error and its save and cancel. */
  const openCard = draft !== null && (
    <GuideStepCard
      step={draft}
      stepNumber={editor.stepNumber}
      imageUrl={editor.imageUrl}
      busy={busy}
      uploading={uploading}
      messages={messages}
      notice={editor.notice}
      onTitle={editor.setTitle}
      onBlock={editor.setBlock}
      onMoveBlock={editor.moveBlock}
      onRemoveBlock={editor.removeBlock}
      onAddParagraph={editor.addParagraph}
      onAddImage={(afterBlockId, file) => void editor.addImage(afterBlockId, file)}
    >
      {editor.problems.length > 0 && (
        <ErrorSummary
          title={SUMMARY_TITLE}
          items={editor.problems.map((problem) => ({
            field: problem.field,
            text: problem.summary,
          }))}
          onJump={editor.jumpTo}
          headingRef={summaryRef}
        />
      )}
      {writeError}
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <Button
          loading={writing}
          disabled={uploading !== null || conflict}
          aria-describedby={conflict ? 'guide-conflict-note' : undefined}
          onClick={() => void editor.saveStep()}
        >
          {SAVE_STEP}
        </Button>
        <TextButton aria-disabled={writing || undefined} onClick={editor.cancelStep}>
          {CANCEL}
        </TextButton>
      </div>
    </GuideStepCard>
  );

  const dialogs = (
    <>
      <ConfirmDialog
        open={editor.leaveQuestion.open}
        title={LEAVE_TITLE}
        tone="careful"
        confirmLabel={LEAVE_CONFIRM}
        cancelLabel={LEAVE_CANCEL}
        onConfirm={editor.leaveQuestion.onConfirm}
        onCancel={editor.leaveQuestion.onCancel}
      >
        <p>{LEAVE_BODY}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={editor.deleting !== null}
        title={deleteStepTitle(deleting + 1)}
        confirmLabel={DELETE_STEP}
        confirming={writing}
        onConfirm={() => void editor.confirmDelete()}
        onCancel={editor.cancelDelete}
      >
        <p>{DELETE_STEP_BODY}</p>
      </ConfirmDialog>
    </>
  );

  // A step's own page: only that step, open; there is no list to put it in.
  if (single) {
    return (
      <div ref={rootRef} className="flex flex-col gap-6">
        <Alert tone="info">{SHARED_NOTE}</Alert>
        {openCard}
        {dialogs}
      </div>
    );
  }

  return (
    <div ref={rootRef} className="flex flex-col gap-6">
      <Alert tone="info">{SHARED_NOTE}</Alert>

      <div id="guide-open-note">
        {openId === null ? (
          <p className="text-small text-muted">{CLOSED_INTRO}</p>
        ) : (
          <Alert tone="info">{openStepIntro(editor.stepNumber)}</Alert>
        )}
      </div>

      {steps.length === 0 && editor.stepNotice === null && !editor.isNew && (
        <p className="text-muted">{NO_STEPS}</p>
      )}

      <ol role="list" className="flex flex-col gap-6">
        {steps.map((step, index) => (
          <Fragment key={step.id}>
            {editor.stepNotice?.at === index && <StepNoticeRow notice={editor.stepNotice} />}
            <li>
              {step.id === openId ? (
                openCard
              ) : (
                <GuideStepSummary
                  step={step}
                  stepNumber={index + 1}
                  isFirst={index === 0}
                  isLast={index === steps.length - 1}
                  locked={openId !== null}
                  lockReasonId="guide-open-note"
                  busy={busy}
                  onEdit={() => editor.openStep(step.id)}
                  onMove={(delta) => void editor.moveStep(step.id, delta)}
                  onDelete={() => editor.askDelete(step.id)}
                />
              )}
            </li>
          </Fragment>
        ))}
        {editor.stepNotice !== null && editor.stepNotice.at >= steps.length && (
          <StepNoticeRow notice={editor.stepNotice} />
        )}
        {editor.isNew && <li>{openCard}</li>}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          disabled={busy || full || openId !== null}
          aria-describedby={full ? 'guide-full' : openId !== null ? 'guide-open-note' : undefined}
          data-guide-focus="add-step"
          onClick={editor.addStep}
        >
          {ADD_STEP}
        </Button>
        {full && (
          <p id="guide-full" className="text-small text-muted">
            {GUIDE_FULL}
          </p>
        )}
      </div>

      {/* Not tied to a card: a move or a deletion that failed has no open step to stand by. */}
      {openId === null && writeError}

      {dialogs}
    </div>
  );
};
