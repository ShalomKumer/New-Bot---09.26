import { useState } from 'react';
import { GUIDE_LIMITS } from '@app/shared';
import type { GuideBlock, GuideStep } from '@app/shared';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import {
  emptyParagraph,
  imageBlock,
  insertBlockAfter,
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
} from './guideContent.js';

/** A note that stands where an item was taken out of the open step: what happened, and that nothing is saved yet. `at` is the place it had. */
export interface DraftNotice {
  readonly at: number;
  readonly text: string;
}

/** A copy of a step that shares nothing with it, so editing the draft can never touch the saved guide. */
const copyOf = (step: GuideStep): GuideStep => ({
  ...step,
  blocks: step.blocks.map((block) => ({ ...block })),
});

/**
 * The draft of ONE step, the one that is open (docs/design/trading.md, round 4, "The guide editor"): its title and its items, and what
 * editing them does. Each change is said politely and, where an item was taken out, by a note where it stood; the focus goes where a
 * person would look next. Nothing is saved here. `dirty` is whether the draft differs from what it was opened as - a new step that was
 * opened and not written in is not a change, so closing it asks nothing. `initial` opens a step at once (a step's own page).
 */
export const useStepDraft = ({
  initial,
  focusOn,
}: {
  readonly initial: GuideStep | null;
  readonly focusOn: (key: string) => void;
}) => {
  const announce = useAnnounce();
  const [draft, setDraft] = useState<GuideStep | null>(() =>
    initial === null ? null : copyOf(initial),
  );
  // What the draft was opened as: the saved step, or the empty one for a step that is new.
  const [opened, setOpened] = useState<GuideStep | null>(initial);
  const [notice, setNotice] = useState<DraftNotice | null>(null);

  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(opened);

  /** Opens a step: the draft is a copy of it. */
  const open = (step: GuideStep) => {
    setDraft(copyOf(step));
    setOpened(step);
    setNotice(null);
  };

  /** Closes the draft, whether it was saved or thrown away. */
  const close = () => {
    setDraft(null);
    setOpened(null);
    setNotice(null);
  };

  /** Tells the person what a change did, and where the focus goes once the draft is redrawn. */
  const settle = (text: string | null, focus: string | null, next: DraftNotice | null = null) => {
    setNotice(next);
    if (focus !== null) focusOn(focus);
    if (text !== null) announce(text);
  };

  /** Types a title; nothing is said, the person is writing. */
  const setTitle = (title: string) =>
    setDraft((current) => (current === null ? current : { ...current, title }));

  /** Puts a changed item in place; nothing is said while the person writes. */
  const setBlock = (blockIndex: number, block: GuideBlock) =>
    setDraft((current) =>
      current === null
        ? current
        : { ...current, blocks: replaceAt(current.blocks, blockIndex, block) },
    );

  /** Adds an empty paragraph at the end of the step, and puts the focus on its text. */
  const addParagraph = (stepNumber: number) => {
    if (draft === null || draft.blocks.length >= GUIDE_LIMITS.maxBlocksPerStep) return;
    const block = emptyParagraph();
    setDraft({ ...draft, blocks: [...draft.blocks, block] });
    settle(paragraphAddedNote(stepNumber), `block:${block.id}`);
  };

  /**
   * A picture that was uploaded comes in right after the item `afterBlockId` (at the end of the step when it follows none, or when that
   * item is no longer there), with no description: the focus goes to the field that asks for it. The place is found by the item's id
   * when the picture arrives, never by the number it had when the button was pressed.
   */
  const addImage = (imageId: string, afterBlockId: string | null, stepNumber: number) => {
    const block = imageBlock(imageId);
    setDraft((current) =>
      current === null
        ? current
        : { ...current, blocks: insertBlockAfter(current.blocks, afterBlockId, block) },
    );
    settle(imageAddedNote(stepNumber), `block:${block.id}`);
  };

  /** Takes an item out of the step (without asking), leaves a note where it was, and puts the focus on the item that took its place. */
  const removeBlock = (blockIndex: number, stepNumber: number) => {
    if (draft === null) return;
    const rest = removeAt(draft.blocks, blockIndex);
    setDraft({ ...draft, blocks: rest });
    const text = itemRemovedNote(itemWhere(blockIndex + 1, stepNumber));
    const successor = rest[blockIndex] ?? rest[blockIndex - 1];
    settle(text, successor === undefined ? `add-block:${draft.id}` : `block:${successor.id}`, {
      at: blockIndex,
      text,
    });
  };

  /** Moves an item one place inside the step, and keeps the focus on the button that was pressed. */
  const moveBlock = (blockIndex: number, delta: -1 | 1, stepNumber: number) => {
    const block = draft?.blocks[blockIndex];
    if (draft === null || block === undefined || draft.blocks[blockIndex + delta] === undefined) {
      return;
    }
    setDraft({ ...draft, blocks: moveItem(draft.blocks, blockIndex, delta) });
    settle(
      itemMovedNote(itemWhere(blockIndex + 1, stepNumber), blockIndex + 1 + delta),
      `block-move:${delta < 0 ? 'up' : 'down'}:${block.id}`,
    );
  };

  return {
    draft,
    dirty,
    notice,
    open,
    close,
    setTitle,
    setBlock,
    addParagraph,
    addImage,
    removeBlock,
    moveBlock,
  };
};
