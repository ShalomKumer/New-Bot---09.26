import { useId, useRef, useState } from 'react';
import { DEFAULT_TIMEFRAMES, normalizeTimeframe } from '@app/shared';
import { TimeframeListEditor } from '../../dna/trading/TimeframeListEditor.js';
import { TimeframeSelect } from '../../dna/trading/TimeframeSelect.js';
import { TextButton } from '../../dna/ui/buttons/TextButton.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import {
  ADD_BUTTON,
  ADD_FIELD_HINT,
  ADD_FIELD_LABEL,
  CANCEL_EDIT,
  EDITOR_INTRO,
  EDITOR_TITLE,
  EDIT_LIST,
  LOADING_LIST,
  LOAD_LIST_FAILED,
  NOT_IN_LIST,
  REMOVE_BUTTON,
  RETRY_LOAD,
  SAVE_LIST,
  SAVING_LIST,
  TIMEFRAME_LABEL,
  TIMEFRAME_PLACEHOLDER,
  clearedNote,
  removeLabel,
} from './timeframeContent.js';
import { timeframeWords } from './timeframeWords.js';
import { useTimeframeList } from './useTimeframeList.js';
import { useTimeframeListEditor } from './useTimeframeListEditor.js';

export interface TimeframeFieldProps {
  /** The form's value, in TradingView's format; '' while nothing is chosen. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly error?: string | undefined;
  /** The form is being sent: the choice and the editor are held (`aria-disabled`). */
  readonly locked?: boolean | undefined;
  /** `2` on the create page, `4` inside the operator's panel (docs/design/trading.md, "the audit"). */
  readonly editorHeading: 2 | 4;
  /**
   * Whether a value that leaves the list is kept: on a strategy that exists it stays, marked "לא ברשימה", until another is chosen
   * (the strategy is not changed); on the create page nothing exists yet, so the choice is cleared, and the page says so.
   */
  readonly keepsUnlisted: boolean;
}

/**
 * The time frame of a strategy: a select of the list the operator keeps, and under it "עריכת הרשימה", which opens the editor of that list
 * inside the form (docs/design/trading.md, round 4). It loads the list itself; while it loads, or if it cannot, the select shows only the
 * value the form holds and says so, with a retry. Validation stays the form's: the choice is one of the formats of a time frame.
 */
export const TimeframeField = ({
  value,
  onChange,
  error,
  locked = false,
  editorHeading,
  keepsUnlisted,
}: TimeframeFieldProps) => {
  const { load, retry, save, redirectOnUnverified } = useTimeframeList();
  const selectRef = useRef<HTMLSelectElement>(null);
  const editorId = useId();
  const [cleared, setCleared] = useState('');

  const list = load.status === 'ready' ? load.list : [];
  // A list that cannot be read must not stop a strategy from being made (the API takes any time frame of the right format): the usual four
  // are offered until it can, and the editor is not, since what it would change is not known.
  const offered = load.status === 'error' ? DEFAULT_TIMEFRAMES : list;
  const {
    open,
    draft,
    addText,
    addError,
    note,
    error: editorError,
    saving,
    containerRef,
    addFieldRef,
    toggleRef,
    removeBlockedReason,
    addBlockedReason,
    openEditor,
    cancel,
    changeAddText,
    add,
    remove,
    saveDraft,
  } = useTimeframeListEditor({
    list,
    save,
    handled: redirectOnUnverified,
    selectRef,
    onSaved: (stored) => {
      // The list changed under the choice: where nothing exists yet the choice is cleared and the page says so; a strategy keeps its own.
      if (value !== '' && !stored.includes(normalizeTimeframe(value)) && !keepsUnlisted) {
        onChange('');
        setCleared(clearedNote(value));
        // A status line that arrives with its words is often not read: the editor's announcement says it after "saved".
        return clearedNote(value);
      }
      return undefined;
    },
  });

  // `1d` written in lower case by an old strategy is the list's `1D`: it is the same choice, so it is not shown as one that left.
  const normalized = normalizeTimeframe(value);
  const listed = offered.includes(normalized);
  const selectValue = listed ? normalized : value;
  const options = offered.map((item) => ({ value: item, words: timeframeWords(item) }));
  const held =
    value === '' || listed
      ? undefined
      : {
          value,
          words: timeframeWords(value),
          // Only a list that is known can say a value is not on it.
          note: load.status === 'ready' ? NOT_IN_LIST : undefined,
        };

  return (
    <div className="flex flex-col gap-2">
      <TimeframeSelect
        label={TIMEFRAME_LABEL}
        name="timeframe"
        options={options}
        value={selectValue}
        placeholder={TIMEFRAME_PLACEHOLDER}
        held={held}
        error={error}
        locked={locked || saving || load.status === 'loading'}
        selectRef={selectRef}
        onChange={(next) => {
          setCleared('');
          onChange(next);
        }}
      />

      {load.status === 'loading' && (
        <p role="status" className="text-small text-muted">
          {LOADING_LIST}
        </p>
      )}
      {load.status === 'error' && (
        <div className="flex flex-col items-start gap-1">
          <Alert tone="error">{LOAD_LIST_FAILED}</Alert>
          <TextButton onClick={retry}>{RETRY_LOAD}</TextButton>
        </div>
      )}
      {cleared !== '' && (
        <p role="status" className="text-small text-muted">
          {cleared}
        </p>
      )}

      {load.status === 'ready' && (
        <>
          <TextButton
            ref={toggleRef}
            aria-expanded={open}
            aria-controls={editorId}
            aria-disabled={locked || undefined}
            onClick={open ? cancel : openEditor}
            className="-ms-2.5 self-start"
          >
            {EDIT_LIST}
          </TextButton>
          {/* In the page even when closed, hidden, so that the button's `aria-controls` points at something that exists. */}
          <div id={editorId} hidden={!open}>
            {open && (
              <TimeframeListEditor
                headingLevel={editorHeading}
                title={EDITOR_TITLE}
                intro={EDITOR_INTRO}
                items={draft.map((item) => ({
                  value: item,
                  words: timeframeWords(item),
                  removeLabel: removeLabel(item),
                }))}
                removeBlockedReason={removeBlockedReason}
                removeButton={REMOVE_BUTTON}
                addLabel={ADD_FIELD_LABEL}
                addHint={ADD_FIELD_HINT}
                addButton={ADD_BUTTON}
                addText={addText}
                addError={addError}
                addBlockedReason={addBlockedReason}
                onAddText={changeAddText}
                onAdd={add}
                onRemove={remove}
                saveButton={SAVE_LIST}
                savingButton={SAVING_LIST}
                cancelButton={CANCEL_EDIT}
                onSave={() => void saveDraft()}
                onCancel={cancel}
                saving={saving}
                note={note}
                error={editorError}
                containerRef={containerRef}
                addFieldRef={addFieldRef}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
};
