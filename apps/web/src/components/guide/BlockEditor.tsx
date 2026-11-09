import { GUIDE_LIMITS } from '@app/shared';
import type { GuideBlock } from '@app/shared';
import { Input } from '../ui/Input.js';
import { TextButton } from '../ui/TextButton.js';

const textareaClass =
  'min-h-24 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 focus:outline-accent disabled:cursor-not-allowed disabled:opacity-50';

interface BlockEditorProps {
  readonly block: GuideBlock;
  readonly stepNumber: number;
  readonly itemNumber: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly imageUrl: (imageId: string) => string;
  readonly disabled: boolean;
  readonly onChange: (block: GuideBlock) => void;
  readonly onMove: (delta: -1 | 1) => void;
  readonly onRemove: () => void;
}

/** The editor of one block of a step - its text, or its picture with the alt text - and the buttons that move or remove it. */
export const BlockEditor = ({
  block,
  stepNumber,
  itemNumber,
  isFirst,
  isLast,
  imageUrl,
  disabled,
  onChange,
  onMove,
  onRemove,
}: BlockEditorProps) => {
  const where = `פריט ${itemNumber} בשלב ${stepNumber}`;

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line p-4">
      {block.type === 'paragraph' ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`text-${block.id}`} className="text-sm font-medium">
            פסקה ({where})
          </label>
          <textarea
            id={`text-${block.id}`}
            value={block.text}
            maxLength={GUIDE_LIMITS.paragraphMax}
            disabled={disabled}
            onChange={(event) => onChange({ ...block, text: event.target.value })}
            className={textareaClass}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <img
            src={imageUrl(block.imageId)}
            alt={block.alt}
            className="max-h-64 w-full rounded-lg border border-line object-contain"
          />
          <Input
            label={`תיאור התמונה, לקוראי מסך (${where})`}
            value={block.alt}
            maxLength={GUIDE_LIMITS.altMax}
            disabled={disabled}
            onChange={(event) => onChange({ ...block, alt: event.target.value })}
          />
        </div>
      )}

      <div className="-ms-3 flex flex-wrap items-center">
        <TextButton
          disabled={disabled || isFirst}
          aria-label={`הזזת ${where} למעלה`}
          onClick={() => onMove(-1)}
        >
          למעלה
        </TextButton>
        <TextButton
          disabled={disabled || isLast}
          aria-label={`הזזת ${where} למטה`}
          onClick={() => onMove(1)}
        >
          למטה
        </TextButton>
        <TextButton
          tone="danger"
          disabled={disabled}
          aria-label={`${block.type === 'image' ? 'הסרת התמונה' : 'מחיקת הפסקה'} (${where})`}
          onClick={onRemove}
        >
          {block.type === 'image' ? 'הסרת התמונה' : 'מחיקת הפסקה'}
        </TextButton>
      </div>
    </li>
  );
};
