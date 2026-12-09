import { useEffect, useRef, useState } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import type { ExchangeId } from '@app/shared';
import type { Guide } from '../../api/botsClient.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import { useBotsClient } from '../../contexts/BotsClientContext.js';
import { useLeaveGuard } from '../../hooks/useLeaveGuard.js';
import { stepAddedNote, stepMovedNote, stepRemovedNote, stepSavedNote } from './guideContent.js';
import { emptyStep, moveItem } from './guideDraft.js';
import { validateStep } from './guideProblems.js';
import { withStep } from './guideSave.js';
import { useFocusTarget } from './useFocusTarget.js';
import { useGuideUpload } from './useGuideUpload.js';
import { useGuideWrite } from './useGuideWrite.js';
import { useStepDraft } from './useStepDraft.js';

export interface GuideEditorProps {
  readonly exchange: ExchangeId;
  readonly guide: Guide;
  /**
   * The one step this page is for (a step's own page, reached from the guide): only that step is shown, already open, and saving it or
   * cancelling leaves through `onDone`. Without it the editor is the list of every step.
   */
  readonly onlyStepId?: string;
  /** Leaves the editor after a step's own page was saved or cancelled; changes that were not saved are asked about before it goes. */
  readonly onDone: () => void;
  /** Throw away this draft and show what is saved now (after someone else saved first). */
  readonly onReload: () => void;
}

/** The note that stands where a step was deleted: what happened, and the place the step had. */
export interface StepNotice {
  readonly at: number;
  readonly text: string;
}

/**
 * The editor of one exchange's guide, one step at a time (docs/design/trading.md, round 4, "The guide editor"). The steps are closed
 * cards; ONE step is opened for editing, with a draft of its own and its own save, and the others wait. A step's save writes that step
 * (`withStep`) against the baseline the last write left, a move and a deletion write at once, and every write goes through
 * `useGuideWrite`, one at a time. What is wrong with the open step is shown only after a save was refused for it, field by field and in
 * the summary, and goes as each is fixed. Leaving with changes that are not saved - by the cancel of the step, the header, or Back - is
 * asked about (`useLeaveGuard`, and the same question for the cancel).
 */
export const useGuideEditor = ({ exchange, guide, onlyStepId, onDone }: GuideEditorProps) => {
  const client = useBotsClient();
  const announce = useAnnounce();
  const rootRef = useRef<HTMLDivElement>(null);
  const focusOn = useFocusTarget(rootRef);
  const write = useGuideWrite(exchange, guide);
  const { saved, mounted } = write;
  const stepDraft = useStepDraft({
    initial:
      onlyStepId === undefined ? null : (saved.steps.find((s) => s.id === onlyStepId) ?? null),
    focusOn,
  });
  const { draft, dirty } = stepDraft;
  const upload = useGuideUpload({
    exchange,
    onError: write.setError,
    onSessionEnded: write.askIfSessionEnded,
  });

  // The fields a refused save named: only these are marked, until the next refused save.
  const [refused, setRefused] = useState<ReadonlySet<string>>(new Set());
  const [refusals, setRefusals] = useState(0);
  const summaryRef = useRef<HTMLHeadingElement>(null);
  const [stepNotice, setStepNotice] = useState<StepNotice | null>(null);
  // The step a deletion is being asked about, and whether the cancel of the open step is being asked about.
  const [deleting, setDeleting] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const busy = write.writing || upload.uploading !== null;
  const openIndex = draft === null ? -1 : saved.steps.findIndex((s) => s.id === draft.id);
  const isNew = draft !== null && openIndex === -1;
  const stepNumber = openIndex === -1 ? saved.steps.length + 1 : openIndex + 1;
  const problems =
    draft === null ? [] : validateStep(draft, stepNumber).filter((p) => refused.has(p.field));
  // Leaving with changes that are not saved is asked about; a step that was just saved goes without it.
  const guard = useLeaveGuard(dirty);

  // A save that was refused takes the focus to the summary, once it is on the page.
  useEffect(() => {
    if (refusals > 0) summaryRef.current?.focus();
  }, [refusals]);

  /** The field of a link of the summary takes the focus (the router would read the link as a navigation of its own). */
  const jumpTo = (field: string) =>
    rootRef.current?.querySelector<HTMLElement>(`[data-guide-field="${field}"]`)?.focus();

  /** Clears what the last step left on the page: the marks of a refused save, the note of a deletion, an old error. */
  const reset = () => {
    setRefused(new Set());
    setStepNotice(null);
    write.setError(null);
  };

  /** Opens a saved step for editing; the others wait. The focus goes to its title. */
  const openStep = (id: string) => {
    const step = saved.steps.find((s) => s.id === id);
    if (busy || draft !== null || step === undefined) return;
    reset();
    stepDraft.open(step);
    focusOn(`title:${id}`);
  };

  /** Opens a new, empty step after the last one; it is written only by its own save. */
  const addStep = () => {
    if (busy || draft !== null || saved.steps.length >= GUIDE_LIMITS.maxSteps) return;
    const step = emptyStep();
    reset();
    stepDraft.open(step);
    focusOn(`title:${step.id}`);
    announce(stepAddedNote(saved.steps.length + 1));
  };

  /** Saves the open step alone, or marks what is missing in it; a saved step goes without being asked, and closes. */
  const saveStep = async () => {
    if (busy || draft === null) return;
    const found = validateStep(draft, stepNumber);
    if (found.length > 0) {
      setRefused(new Set(found.map((problem) => problem.field)));
      setRefusals((count) => count + 1);
      return;
    }

    const step = draft;
    const number = stepNumber;
    const answer = await write.write((current) => withStep(current, step));
    if (answer === null || !mounted.current) return;
    setRefused(new Set());
    stepDraft.close();
    announce(stepSavedNote(number));
    if (onlyStepId !== undefined) guard.leaveFreely(onDone);
    else focusOn(`edit-step:${step.id}`);
  };

  /** Throws the draft away: the step stays as it was saved. */
  const finishCancel = () => {
    if (draft === null) return;
    const { id } = draft;
    const wasNew = isNew;
    stepDraft.close();
    reset();
    setCancelling(false);
    if (onlyStepId !== undefined) guard.leaveFreely(onDone);
    else focusOn(wasNew ? 'add-step' : `edit-step:${id}`);
  };

  /** The cancel of the open step: asked about when the draft has changes, otherwise it closes; held while a write or a picture is on its way. */
  const cancelStep = () => {
    if (busy) return;
    if (dirty) setCancelling(true);
    else finishCancel();
  };

  /** Moves a closed step one place; it is written at once, and the focus stays on the button that was pressed. */
  const moveStep = async (id: string, delta: -1 | 1) => {
    const from = saved.steps.findIndex((s) => s.id === id);
    if (busy || draft !== null || saved.steps[from + delta] === undefined) return;
    setStepNotice(null);
    const answer = await write.write((current) => {
      const at = current.findIndex((s) => s.id === id);
      return at === -1 ? current : moveItem(current, at, delta);
    });
    if (answer === null || !mounted.current) return;
    announce(stepMovedNote(from + 1, from + 1 + delta));
    focusOn(`step-move:${delta < 0 ? 'up' : 'down'}:${id}`);
  };

  /** Deleting a step is asked about first; the answer to the question is `confirmDelete`. */
  const askDelete = (id: string) => {
    if (busy || draft !== null) return;
    setDeleting(id);
  };

  /** Deletes the step that was asked about, at once, leaves a note where it was, and puts the focus on the step that took its place. */
  const confirmDelete = async () => {
    const id = deleting;
    if (id === null) return;
    const index = saved.steps.findIndex((s) => s.id === id);
    const rest = saved.steps.filter((s) => s.id !== id);
    const answer = await write.write((current) => current.filter((s) => s.id !== id));
    if (!mounted.current) return;
    setDeleting(null);
    if (answer === null) return;
    const text = stepRemovedNote(index + 1);
    const successor = rest[index] ?? rest[index - 1];
    setStepNotice({ at: index, text });
    focusOn(successor === undefined ? 'add-step' : `step:${successor.id}`);
    announce(text);
  };

  /** Sends a picture for the open step, to land right after the item `afterBlockId` (the end of the step when none); it joins the draft with no description. */
  const addImage = async (afterBlockId: string | null, file: File | undefined) => {
    if (busy || draft === null) return;
    const number = stepNumber;
    const imageId = await upload.upload({ stepId: draft.id, afterBlockId }, file);
    if (imageId === null || !mounted.current) return;
    stepDraft.addImage(imageId, afterBlockId, number);
  };

  /** The one question of the editor: leaving with changes (the guard) or cancelling a step that has some. */
  const leaveQuestion = guard.asking
    ? { open: true, onConfirm: guard.leave, onCancel: guard.stay }
    : { open: cancelling, onConfirm: finishCancel, onCancel: () => setCancelling(false) };

  return {
    rootRef,
    imageUrl: client.guideImageUrl,
    steps: saved.steps,
    draft,
    isNew,
    stepNumber,
    openId: draft?.id ?? null,
    notice: stepDraft.notice,
    stepNotice,
    problems,
    summaryRef,
    error: write.error,
    conflict: write.conflict,
    writing: write.writing,
    uploading: upload.uploading,
    busy,
    dirty,
    deleting,
    leaveQuestion,
    jumpTo,
    openStep,
    addStep,
    saveStep,
    cancelStep,
    moveStep,
    askDelete,
    confirmDelete,
    cancelDelete: () => setDeleting(null),
    addImage,
    setTitle: stepDraft.setTitle,
    setBlock: stepDraft.setBlock,
    addParagraph: () => stepDraft.addParagraph(stepNumber),
    removeBlock: (blockIndex: number) => stepDraft.removeBlock(blockIndex, stepNumber),
    moveBlock: (blockIndex: number, delta: -1 | 1) =>
      stepDraft.moveBlock(blockIndex, delta, stepNumber),
  };
};
