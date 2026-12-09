import type { GuideBlock } from '@app/shared';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Textarea } from '../../dna/ui/fields/Textarea.js';
import {
  DELETE_PARAGRAPH,
  MOVE_DOWN,
  MOVE_UP,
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
  /** What is wrong with this block's field, once a save was refused for it. */
  readonly message: string | undefined;
  readonly onChange: (block: GuideBlock) => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onRemove: () => void;
}

/**
 * One item of a step, as a box inside its card: a paragraph (a text box) or a picture with the box for its description. Moving and
 * deleting a paragraph are words with their full name for a reader ("הזזת פריט 2 בשלב 1 למעלה"); a picture is deleted by the trash in its
 * own corner, and its description is a box of two lines, so a long one is not cut off. A move button at an end of the list says it
 * cannot work with `aria-disabled` and keeps the focus, so a button that was just pressed to reach the end is not left under the
 * person's hand.
 */
export const GuideBlockCard = ({
  block,
  stepNumber,
  itemNumber,
  isFirst,
  isLast,
  imageUrl,
  busy,
  message,
  onChange,
  onMove,
  onRemove,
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
          <div className="relative">
            <img
              src={imageUrl(block.imageId)}
              alt={block.alt}
              className="max-h-64 w-full rounded-field border border-line object-contain"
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
