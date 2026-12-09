import { TrashIcon } from '../../dna/icons/icons.js';

export interface ImageRemoveButtonProps {
  /** The whole name a reader gets ("מחיקת התמונה (פריט 2 בשלב 1)"): the button has an icon and no word of its own (iron rule A4). */
  readonly label: string;
  /** The editor is saving or uploading: the button says it cannot work with `aria-disabled` and keeps the focus. */
  readonly busy: boolean;
  readonly onRemove: () => void;
}

/**
 * The trash in the top corner of a picture in the editor (docs/design/trading.md, round 4, "The guide editor"): it deletes that picture
 * and replaces the word button the item had. Place it inside a `relative` box that holds the picture. It is red for deleting only, 44 px
 * wide and high, on a surface of its own so it is seen over any screenshot, and the edge of the circle carries the 3:1 that the picture
 * under it cannot. Like every button of the editor it is never `disabled`: the press of an unavailable one is swallowed.
 */
export const ImageRemoveButton = ({ label, busy, onRemove }: ImageRemoveButtonProps) => (
  <button
    type="button"
    aria-label={label}
    aria-disabled={busy || undefined}
    onClick={(event) => {
      if (busy) {
        event.preventDefault();
        return;
      }
      onRemove();
    }}
    className="absolute end-2 top-2 inline-flex size-11 cursor-pointer items-center justify-center rounded-full border-[1.5px] border-line-strong bg-surface text-danger-text hover:bg-surface-2 aria-disabled:cursor-not-allowed aria-disabled:text-muted aria-disabled:hover:bg-surface"
  >
    <TrashIcon />
  </button>
);
