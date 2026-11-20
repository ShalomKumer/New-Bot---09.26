import { useEffect, useRef, useState } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import type { GuideBlock, GuideStep } from '@app/shared';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import {
  emptyParagraph,
  emptyStep,
  imageBlock,
  moveItem,
  removeAt,
  replaceAt,
} from './guideDraft.js';
import {
  imageAddedNote,
  itemMovedNote,
  itemRemovedNote,
  itemWhere,
  paragraphAddedNote,
  stepAddedNote,
  stepMovedNote,
  stepRemovedNote,
} from './guideContent.js';

/**
 * A note that stands where something was taken out (docs/design/trading.md, round 4): it says what happened and that nothing is saved
 * yet. `scope` is `steps` for a step and the step's id for an item; `at` is the place the thing had.
 */
export interface DraftNotice {
  readonly scope: string;
  readonly at: number;
  readonly text: string;
}

/**
 * The draft of the guide's steps and what editing it does: each change is said politely and, where something was taken out, by a note
 * where it stood; the focus goes where a person would look next - the thing that took its place, the new field, or the same button
 * where it moved to (a node that is moved may lose the focus). Nothing is saved here. The focus targets are the `data-guide-focus`
 * keys that the cards carry, found inside `rootRef`.
 */
export const useGuideDraft = (initial: readonly GuideStep[]) => {
  const announce = useAnnounce();
  const rootRef = useRef<HTMLDivElement>(null);
  const [steps, setSteps] = useState<GuideStep[]>(() => initial.map((step) => ({ ...step })));
  const [notice, setNotice] = useState<DraftNotice | null>(null);
  const pendingFocus = useRef<string | null>(null);

  // The draft is redrawn before the focus moves: the thing the focus goes to exists only then.
  useEffect(() => {
    const key = pendingFocus.current;
    pendingFocus.current = null;
    if (key === null) return;
    rootRef.current?.querySelector<HTMLElement>(`[data-guide-focus="${key}"]`)?.focus();
  }, [steps]);

  /** Tells the person what a change did, and where the focus goes once the draft is redrawn. */
  const settle = (text: string | null, focus: string | null, next: DraftNotice | null = null) => {
    setNotice(next);
    pendingFocus.current = focus;
    if (text !== null) announce(text);
  };

  /** Puts a step in place of the one at `index`. */
  const replaceStep = (index: number, step: GuideStep) =>
    setSteps((current) => replaceAt(current, index, step));

  /** Types a title for a step; nothing is said, the person is writing. */
  const setTitle = (index: number, title: string) => {
    const step = steps[index];
    if (step !== undefined) replaceStep(index, { ...step, title });
  };

  /** Puts a changed item in place, in its step; nothing is said while the person writes. */
  const setBlock = (index: number, blockIndex: number, block: GuideBlock) => {
    const step = steps[index];
    if (step !== undefined)
      replaceStep(index, { ...step, blocks: replaceAt(step.blocks, blockIndex, block) });
  };

  /** Adds an empty step at the end, and puts the focus on its title. */
  const addStep = () => {
    if (steps.length >= GUIDE_LIMITS.maxSteps) return;
    const step = emptyStep();
    setSteps([...steps, step]);
    settle(stepAddedNote(steps.length + 1), `title:${step.id}`);
  };

  /** Takes a step out of the draft (without asking), leaves a note where it was, and puts the focus on the step that took its place. */
  const removeStep = (index: number) => {
    const rest = removeAt(steps, index);
    setSteps(rest);
    const text = stepRemovedNote(index + 1);
    // The step that took its place, or the one before it, or the button that adds one when none is left.
    const successor = rest[index] ?? rest[index - 1];
    settle(text, successor === undefined ? 'add-step' : `step:${successor.id}`, {
      scope: 'steps',
      at: index,
      text,
    });
  };

  /** Moves a step one place, and keeps the focus on the button that was pressed, where the step is now. */
  const moveStep = (index: number, delta: -1 | 1) => {
    const step = steps[index];
    if (step === undefined || steps[index + delta] === undefined) return;
    setSteps(moveItem(steps, index, delta));
    settle(
      stepMovedNote(index + 1, index + 1 + delta),
      `step-move:${delta < 0 ? 'up' : 'down'}:${step.id}`,
    );
  };

  /** Adds an empty paragraph to a step, and puts the focus on its text. */
  const addParagraph = (index: number) => {
    const step = steps[index];
    if (step === undefined || step.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep) return;
    const block = emptyParagraph();
    replaceStep(index, { ...step, blocks: [...step.blocks, block] });
    settle(paragraphAddedNote(index + 1), `block:${block.id}`);
  };

  /** A picture that was uploaded for a step comes in with no description: the focus goes to the field that asks for it. */
  const addImage = (stepId: string, imageId: string, stepNumber: number) => {
    const block = imageBlock(imageId);
    setSteps((current) =>
      current.map((step) =>
        step.id === stepId ? { ...step, blocks: [...step.blocks, block] } : step,
      ),
    );
    settle(imageAddedNote(stepNumber), `block:${block.id}`);
  };

  /** Takes an item out of a step (without asking), leaves a note where it was, and puts the focus on the item that took its place. */
  const removeBlock = (index: number, blockIndex: number) => {
    const step = steps[index];
    if (step === undefined) return;
    const rest = removeAt(step.blocks, blockIndex);
    replaceStep(index, { ...step, blocks: rest });
    const text = itemRemovedNote(itemWhere(blockIndex + 1, index + 1));
    const successor = rest[blockIndex] ?? rest[blockIndex - 1];
    settle(text, successor === undefined ? `add-block:${step.id}` : `block:${successor.id}`, {
      scope: step.id,
      at: blockIndex,
      text,
    });
  };

  /** Moves an item one place inside its step, and keeps the focus on the button that was pressed. */
  const moveBlock = (index: number, blockIndex: number, delta: -1 | 1) => {
    const step = steps[index];
    const block = step?.blocks[blockIndex];
    if (
      step === undefined ||
      block === undefined ||
      step.blocks[blockIndex + delta] === undefined
    ) {
      return;
    }
    replaceStep(index, { ...step, blocks: moveItem(step.blocks, blockIndex, delta) });
    settle(
      itemMovedNote(itemWhere(blockIndex + 1, index + 1), blockIndex + 1 + delta),
      `block-move:${delta < 0 ? 'up' : 'down'}:${block.id}`,
    );
  };

  return {
    rootRef,
    steps,
    notice,
    setTitle,
    setBlock,
    addStep,
    removeStep,
    moveStep,
    addParagraph,
    addImage,
    removeBlock,
    moveBlock,
  };
};
