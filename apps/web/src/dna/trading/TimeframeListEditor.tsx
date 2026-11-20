import { useId } from 'react';
import type { KeyboardEvent, RefObject } from 'react';
import { Button } from '../ui/buttons/Button.js';
import { TextButton } from '../ui/buttons/TextButton.js';
import { Alert } from '../ui/feedback/Alert.js';
import { Input } from '../ui/fields/Input.js';
import { Num } from '../ui/Num.js';

export interface TimeframeListItem {
  /** The value in TradingView's format ("4h"). */
  readonly value: string;
  /** The same in words ("4 שעות"). */
  readonly words: string;
  /** The remove button's name in full for a screen reader ("הסרת הטווח 4 שעות"). */
  readonly removeLabel: string;
}

export interface TimeframeListEditorProps {
  /** `h2` on the create page, where it is a part of the page; `h4` inside the operator's panel, below its sections. */
  readonly headingLevel: 2 | 4;
  readonly title: string;
  readonly intro: string;
  readonly items: readonly TimeframeListItem[];
  /** Why a value cannot leave (the list keeps one), or null when it can. A button that cannot work says why beside it. */
  readonly removeBlockedReason: string | null;
  readonly removeButton: string;
  /** The box that adds a value, and the reason it cannot while the list is full. */
  readonly addLabel: string;
  readonly addHint: string;
  readonly addButton: string;
  readonly addText: string;
  readonly addError: string | undefined;
  readonly addBlockedReason: string | null;
  readonly onAddText: (text: string) => void;
  readonly onAdd: () => void;
  readonly onRemove: (value: string) => void;
  readonly saveButton: string;
  readonly savingButton: string;
  readonly cancelButton: string;
  readonly onSave: () => void;
  readonly onCancel: () => void;
  /** The list is being saved: the box is read-only and the buttons wait. */
  readonly saving: boolean;
  /** A polite line that says what the last change did ("הטווח שעה הוסר מהטיוטה…"); empty says nothing. */
  readonly note: string;
  /** What went wrong with the save, inside the editor: a lost connection. */
  readonly error: string | null;
  /** The editor's own box, which the logic reads to put the focus on a row's button. */
  readonly containerRef: RefObject<HTMLDivElement | null>;
  /** The box that adds a value, so the focus can go to it. */
  readonly addFieldRef: RefObject<HTMLInputElement | null>;
}

/**
 * The editor of the list of time frames, inside the form that holds the select (docs/design/trading.md, round 4). It changes a draft:
 * nothing is saved until "שמירת הרשימה", which is an outline - the form's own button stays the only filled one. It is not a `form`
 * (it sits in one), so Enter in its box adds the value and does not send the page. Controlled from outside, with no state of its own.
 */
export const TimeframeListEditor = ({
  headingLevel,
  title,
  intro,
  items,
  removeBlockedReason,
  removeButton,
  addLabel,
  addHint,
  addButton,
  addText,
  addError,
  addBlockedReason,
  onAddText,
  onAdd,
  onRemove,
  saveButton,
  savingButton,
  cancelButton,
  onSave,
  onCancel,
  saving,
  note,
  error,
  containerRef,
  addFieldRef,
}: TimeframeListEditorProps) => {
  const Heading = headingLevel === 2 ? 'h2' : 'h4';
  const id = useId();
  const removeReasonId = `${id}-remove-reason`;
  const addReasonId = `${id}-add-reason`;
  const removeBlocked = removeBlockedReason !== null;
  const addBlocked = addBlockedReason !== null;

  const addOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    // The page's form must not be sent by it.
    event.preventDefault();
    if (!saving && !addBlocked) onAdd();
  };

  return (
    <div
      ref={containerRef}
      className="flex max-w-lg flex-col gap-4 rounded-card border border-line bg-surface-2 p-4"
    >
      <div className="flex flex-col gap-1">
        <Heading className="text-field font-semibold">{title}</Heading>
        <p className="text-small text-muted">{intro}</p>
      </div>

      <ul role="list" aria-label={title} className="flex flex-col divide-y divide-line">
        {items.map((item) => (
          <li key={item.value} className="flex flex-wrap items-center justify-between gap-x-3">
            <span className="flex flex-wrap items-baseline gap-x-2.5 py-2">
              <span className="text-label font-medium">{item.words}</span>
              <span className="text-small text-muted">
                <Num>{item.value}</Num>
              </span>
            </span>
            <TextButton
              tone="danger"
              aria-label={item.removeLabel}
              aria-disabled={removeBlocked || saving || undefined}
              aria-describedby={removeBlocked ? removeReasonId : undefined}
              data-timeframe-remove={item.value}
              onClick={() => onRemove(item.value)}
            >
              {removeButton}
            </TextButton>
          </li>
        ))}
      </ul>
      {removeBlocked && (
        <p id={removeReasonId} className="text-small text-muted">
          {removeBlockedReason}
        </p>
      )}

      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-48 flex-1">
          <Input
            ref={addFieldRef}
            label={addLabel}
            hint={addHint}
            error={addError}
            dir="ltr"
            value={addText}
            readOnly={saving}
            autoComplete="off"
            aria-describedby={addBlocked ? addReasonId : undefined}
            onChange={(event) => onAddText(event.target.value)}
            onKeyDown={addOnEnter}
          />
        </div>
        <Button
          variant="outline"
          disabled={saving || addBlocked}
          aria-describedby={addBlocked ? addReasonId : undefined}
          onClick={onAdd}
          className="sm:mt-8"
        >
          {addButton}
        </Button>
      </div>
      {addBlocked && (
        <p id={addReasonId} className="text-small text-muted">
          {addBlockedReason}
        </p>
      )}

      {/* Always in the page, so that what is put in it is read. */}
      <p aria-live="polite" className={note === '' ? 'sr-only' : 'text-small text-muted'}>
        {note}
      </p>
      {error !== null && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" loading={saving} onClick={onSave}>
          {saving ? savingButton : saveButton}
        </Button>
        <TextButton aria-disabled={saving || undefined} onClick={onCancel}>
          {cancelButton}
        </TextButton>
      </div>
    </div>
  );
};
