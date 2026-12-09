import type { GuideBlock } from '@app/shared';
import { Loader2Icon, PlusIcon } from '../../dna/icons/icons.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Textarea } from '../../dna/ui/fields/Textarea.js';
import {
  ADD_IMAGE,
  DELETE_PARAGRAPH,
  MOVE_DOWN,
  MOVE_UP,
  UPLOADING,
  addImageAfterLabel,
  altLabel,
  itemWhere,
  moveItemLabel,
  paragraphLabel,
  removeImageLabel,
} from './guideContent.js';
import { altField, textField } from './guideProblems.js';
import { ImageRemoveButton } from './ImageRemoveButton.js';

interface GuideBlockCardProps {
  readonly block: GuideBlock;
  readonly stepNumber: number;
  readonly itemNumber: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  /** Where the picture of an image block is served from. */
  readonly imageUrl: (imageId: string) => string;
  /** The editor is saving or uploading: the fields are read-only and the buttons wait (`aria-disabled`, never `disabled`). */
  readonly busy: boolean;
  /** The step already holds the most items the API takes: adding a picture after this item is locked, for the reason the id names. */
  readonly full: boolean;
  /** The element that says why adding is locked, tied to the button with `aria-describedby`. */
  readonly fullReasonId: string;
  /** A picture that follows this item is being sent: its button says so. */
  readonly uploadingAfter: boolean;
  /** What is wrong with this block's field, once a save was refused for it. */
  readonly message: string | undefined;
  readonly onChange: (block: GuideBlock) => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onRemove: () => void;
  /** Opens the picker for a picture that will land right after this item. */
  readonly onAddImage: () => void;
}

/**
 * One item of a step, as a box inside its card: a paragraph (a text box) or a picture with the box for its description. Moving, adding
 * a picture after it and deleting a paragraph are words with their full name for a reader ("הזזת פריט 2 בשלב 1 למעלה"); a picture is
 * deleted by the trash in its own corner, and its description is a box of two lines, so a long one is not cut off. A button that cannot
 * work says so with `aria-disabled` and keeps the focus, so a button that was just pressed to reach the end of the list is not left
 * under the person's hand.
 */
export const GuideBlockCard = ({
  block,
  stepNumber,
  itemNumber,
  isFirst,
  isLast,
  imageUrl,
  busy,
  full,
  fullReasonId,
  uploadingAfter,
  message,
  onChange,
  onMove,
  onRemove,
  onAddImage,
}: GuideBlockCardProps) => {
  const where = itemWhere(itemNumber, stepNumber);

  return (
    <li className="flex flex-col gap-3 rounded-field border border-line p-4">
      {block.type === 'paragraph' ? (
        <Textarea
          label={paragraphLabel(where)}
          value={block.text}
          error={message}
          readOnly={busy}
          data-guide-field={textField(block.id)}
          data-guide-focus={`block:${block.id}`}
          onChange={(event) => onChange({ ...block, text: event.target.value })}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {/* The box is the picture's own size, so the trash sits on the picture's corner and not on a frame's far edge. */}
          <div className="relative mx-auto w-fit max-w-full">
            <img
              src={imageUrl(block.imageId)}
              alt={block.alt}
              className="block max-h-64 w-auto max-w-full rounded-field border border-line object-contain"
            />
            <ImageRemoveButton label={removeImageLabel(where)} busy={busy} onRemove={onRemove} />
          </div>
          <Textarea
            label={altLabel(where)}
            rows={2}
            value={block.alt}
            error={message}
            readOnly={busy}
            data-guide-field={altField(block.id)}
            data-guide-focus={`block:${block.id}`}
            onChange={(event) => onChange({ ...block, alt: event.target.value })}
          />
        </div>
      )}

      <div className="-ms-2.5 flex flex-wrap items-center">
        <TextButton
          aria-disabled={busy || isFirst || undefined}
          aria-label={moveItemLabel(where, true)}
          data-guide-focus={`block-move:up:${block.id}`}
          onClick={() => onMove(-1)}
        >
          {MOVE_UP}
        </TextButton>
        <TextButton
          aria-disabled={busy || isLast || undefined}
          aria-label={moveItemLabel(where, false)}
          data-guide-focus={`block-move:down:${block.id}`}
          onClick={() => onMove(1)}
        >
          {MOVE_DOWN}
        </TextButton>
        <TextButton
          className="gap-1.5"
          aria-disabled={busy || full || undefined}
          aria-label={addImageAfterLabel(where)}
          aria-describedby={full ? fullReasonId : undefined}
          data-guide-focus={`add-image-after:${block.id}`}
          onClick={onAddImage}
        >
          {uploadingAfter ? <Loader2Icon className="animate-spin" /> : <PlusIcon />}
          {uploadingAfter ? UPLOADING : ADD_IMAGE}
        </TextButton>
        {block.type === 'paragraph' && (
          <TextButton
            tone="danger"
            aria-disabled={busy || undefined}
            aria-label={`${DELETE_PARAGRAPH} (${where})`}
            onClick={onRemove}
          >
            {DELETE_PARAGRAPH}
          </TextButton>
        )}
      </div>
    </li>
  );
};
