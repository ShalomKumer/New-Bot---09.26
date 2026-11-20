import { useEffect, useRef, useState } from 'react';
import { describeError } from '../../api/messages.js';
import { useAnnounce } from '../../contexts/AnnouncerContext.js';
import {
  ADD_BLOCKED,
  REMOVE_BLOCKED,
  SAVED_NOTE,
  addedNote,
  removedNote,
} from './timeframeContent.js';
import {
  canAddTimeframe,
  canRemoveTimeframe,
  checkNewTimeframe,
  withTimeframe,
  withoutTimeframe,
} from './timeframeDraft.js';

interface UseTimeframeListEditorInput {
  /** The list as the server has it. The draft starts from it each time the editor opens. */
  readonly list: readonly string[];
  /** Saves a draft and gives back the list the server stored; throws when it could not. */
  readonly save: (draft: readonly string[]) => Promise<readonly string[]>;
  /**
   * Called with the stored list after a save, so the form can react (a value that left the list). What it returns is said after "saved", in
   * the same announcement: the page has one polite region, and a second announcement would replace the first.
   */
  readonly onSaved: (stored: readonly string[]) => string | undefined;
  /** Handles an error the editor cannot say itself (an unverified address); true when it did. */
  readonly handled: (error: unknown) => boolean;
  /** The select, where the focus goes after the list was saved. */
  readonly selectRef: { readonly current: HTMLSelectElement | null };
}

/** Where the focus goes once the draft has been redrawn: a row's remove button, or the box that adds a value. */
type PendingFocus = { readonly kind: 'remove'; readonly value: string } | { readonly kind: 'add' };

/**
 * The state and the acts of the editor of the list of time frames: a draft that is changed and nothing else until "שמירת הרשימה", the
 * checks of a typed value, the polite sentence for each change, and the focus (the next row's button, or the box that adds, and after
 * a save the select). Cancelling drops the draft without a dialog: it is a few rows.
 */
export const useTimeframeListEditor = ({
  list,
  save,
  onSaved,
  handled,
  selectRef,
}: UseTimeframeListEditorInput) => {
  const announce = useAnnounce();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<readonly string[]>(list);
  const [addText, setAddText] = useState('');
  const [addError, setAddError] = useState<string | undefined>(undefined);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const addFieldRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<PendingFocus | null>(null);

  // The draft is redrawn before the focus moves: the next row's button exists only then.
  useEffect(() => {
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target === null) return;
    if (target.kind === 'add') {
      addFieldRef.current?.focus();
      return;
    }
    const buttons = containerRef.current?.querySelectorAll<HTMLElement>('[data-timeframe-remove]');
    const next = [...(buttons ?? [])].find(
      (button) => button.dataset['timeframeRemove'] === target.value,
    );
    (next ?? addFieldRef.current)?.focus();
  }, [draft]);

  /** Opens the editor on the list as it is now. */
  /** Opens the editor on a draft that starts as the list is now. */
  const openEditor = () => {
    setDraft(list);
    setAddText('');
    setAddError(undefined);
    setNote('');
    setError(null);
    setOpen(true);
  };

  /** Closes it and drops the draft; the focus goes back to the button that opened it, which is the one thing left to land on. */
  const cancel = () => {
    if (saving) return;
    setOpen(false);
    toggleRef.current?.focus();
  };

  /** Types in the box that adds; what was said about the last try goes. */
  const changeAddText = (text: string) => {
    setAddText(text);
    setAddError(undefined);
  };

  /** Adds the typed value to the draft (longest first), or says what is wrong with it, aloud too. */
  const add = () => {
    if (saving) return;
    if (!canAddTimeframe(draft)) {
      setAddError(ADD_BLOCKED);
      announce(ADD_BLOCKED);
      return;
    }
    const checked = checkNewTimeframe(addText, draft);
    if (!checked.ok) {
      setAddError(checked.error);
      // The focus is in the box already, so its description would not be read again: the sentence is said.
      announce(checked.error);
      addFieldRef.current?.focus();
      return;
    }
    setDraft((current) => withTimeframe(current, checked.value));
    setAddText('');
    setAddError(undefined);
    setNote(addedNote(checked.value));
    pendingFocus.current = { kind: 'add' };
  };

  /** Takes a value out of the draft, keeping at least one, and puts the focus on the row that took its place. */
  const remove = (value: string) => {
    if (saving || !canRemoveTimeframe(draft)) return;
    const index = draft.indexOf(value);
    const rest = withoutTimeframe(draft, value);
    setDraft(rest);
    setNote(removedNote(value));
    // The row that takes its place, or the one before it when it was the last, or the box that adds when the list is left empty of rows.
    const successor = rest[index] ?? rest[index - 1];
    pendingFocus.current =
      successor === undefined ? { kind: 'add' } : { kind: 'remove', value: successor };
  };

  /** Saves the draft. A failure stays inside the editor, with the draft as it was. */
  const saveDraft = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const stored = await save(draft);
      setOpen(false);
      const extra = onSaved(stored);
      announce(extra === undefined ? SAVED_NOTE : `${SAVED_NOTE} ${extra}`);
      selectRef.current?.focus();
    } catch (failure) {
      if (!handled(failure)) setError(describeError(failure));
    } finally {
      setSaving(false);
    }
  };

  return {
    open,
    draft,
    addText,
    addError,
    note,
    error,
    saving,
    containerRef,
    addFieldRef,
    toggleRef,
    removeBlockedReason: canRemoveTimeframe(draft) ? null : REMOVE_BLOCKED,
    addBlockedReason: canAddTimeframe(draft) ? null : ADD_BLOCKED,
    openEditor,
    cancel,
    changeAddText,
    add,
    remove,
    saveDraft,
  };
};
