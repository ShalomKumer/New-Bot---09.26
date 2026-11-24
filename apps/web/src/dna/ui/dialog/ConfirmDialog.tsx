import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AlertTriangleIcon, TrashIcon } from '../../icons/icons.js';
import { Button } from '../buttons/Button.js';
import { SeriousNote } from '../feedback/SeriousNote.js';

export interface ConfirmDialogProps {
  /** Whether the question is open. The caller owns this, so a refused or failed answer keeps it open. */
  readonly open: boolean;
  /** Names the thing: "למחוק את הבוט ETH סווינג?". */
  readonly title: string;
  /** The site's own sentence about what the act does. */
  readonly children?: ReactNode;
  /** What the act does to money or positions, in the serious zone's mark (rule 3 of docs/design/account.md). */
  readonly consequence?: ReactNode;
  /** A verb that names the act, never "אישור" or "כן" ("מחיקת הבוט"): colour is not the only sign (rule A4). */
  readonly confirmLabel: string;
  /**
   * The weight of the act. `danger` (the default) is a deletion: the red button with the trash. `careful` is an act that turns something
   * off or replaces it ("השבתת הבוט", "החלפת הסוד"): the thick outline, not red - red is for deleting only (rule 9 of docs/design.md,
   * rule 3 of docs/design/trading.md).
   */
  readonly tone?: 'danger' | 'careful';
  /** The way out; "ביטול" unless the page says better. */
  readonly cancelLabel?: string;
  readonly onConfirm: () => void;
  /** Escape, the cancel button: the caller closes. It is not asked while the act is being sent, and nothing closes by itself. */
  readonly onCancel: () => void;
  /** The act is being sent: the red button shows a turning icon and stays where it is, and the question cannot be cancelled. */
  readonly confirming?: boolean;
  /**
   * For a question that holds a form (a password): the id of that form, which is inside `children`. The confirming button then SUBMITS it
   * instead of calling `onConfirm` - so Enter in a field does what the button does, and the form's own `onSubmit` is the one that decides.
   * "ביטול" stays a plain button, so Enter can never cancel. Without it nothing changes.
   */
  readonly formId?: string;
}

/**
 * The one component that confirms an act that cannot be undone (docs/design/account.md, round 2 and rule 3; the shape was approved
 * in use on the "my bots" page). It is the native `<dialog>` opened with `showModal()`, which makes the page behind it inert, keeps
 * Tab inside and lets Escape ask to close. On top of that: focus starts on "ביטול" (the safe way out is read first and is the
 * first in the order), goes back to the button that opened the question, and the red button is the one filled button of the screen
 * and is named for the act. On a phone the two buttons stack, "ביטול" above, so the tab order is the visual order.
 */
export const ConfirmDialog = ({
  open,
  title,
  children,
  consequence,
  confirmLabel,
  tone = 'danger',
  cancelLabel = 'ביטול',
  onConfirm,
  onCancel,
  confirming = false,
  formId,
}: ConfirmDialogProps) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();
  const bodyId = useId();
  const consequenceId = useId();
  // What a screen reader reads on opening: the sentence and, when there is one, what the act does to money or positions - the one thing
  // a person must not miss on a question that cannot be undone, so it is part of the dialog's description and not only on the page.
  const describedBy =
    [children !== undefined ? bodyId : null, consequence !== undefined ? consequenceId : null]
      .filter((id) => id !== null)
      .join(' ') || undefined;

  // The caller's `open` is the truth: the element is opened and closed to match it.
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      opener.current = document.activeElement;
      element.showModal();
      cancel.current?.focus();
    } else if (!open && element.open) {
      element.close();
      if (opener.current instanceof HTMLElement && opener.current.isConnected) {
        opener.current.focus();
      }
      opener.current = null;
    }
  }, [open]);

  // Whatever closes the element (Escape, a browser) is the caller's to decide: the native close is refused and `open` rules.
  const ask = (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!confirming) onCancel();
  };

  // A browser may close the element without asking first (a second Escape with nothing pressed in between): the caller's `open` would
  // go on saying "open" over a closed element, and the question could never be opened again. A close the effect made itself arrives
  // when `open` is already false, so only a close that the caller did not ask for is passed on.
  const closedByTheBrowser = () => {
    if (open && !confirming) onCancel();
  };

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={describedBy}
      onCancel={ask}
      onClose={closedByTheBrowser}
      className="m-auto w-[min(30rem,calc(100%-2rem))] max-w-none rounded-dialog border border-line bg-surface p-5.5 text-ink shadow-(--sh-card) backdrop:bg-ink/55 min-[520px]:p-6.5"
    >
      <div className="flex flex-col gap-(--sp-stack)">
        <h2 id={titleId} className="flex items-start gap-2.5 text-section font-semibold">
          <AlertTriangleIcon className="mt-1 shrink-0" />
          <span>{title}</span>
        </h2>
        {children !== undefined && (
          <div id={bodyId} className="flex flex-col gap-3 text-body">
            {children}
          </div>
        )}
        {consequence !== undefined && (
          <div id={consequenceId}>
            <SeriousNote>{consequence}</SeriousNote>
          </div>
        )}
        <div className="flex flex-col gap-3 min-[520px]:flex-row min-[520px]:justify-start">
          <Button ref={cancel} variant="outline" onClick={onCancel} disabled={confirming}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'outline-thick'}
            {...(formId === undefined
              ? { onClick: onConfirm }
              : { type: 'submit' as const, form: formId })}
            loading={confirming}
          >
            {tone === 'danger' && !confirming && <TrashIcon />}
            {confirmLabel}
          </Button>
        </div>
      </div>
    </dialog>
  );
};
