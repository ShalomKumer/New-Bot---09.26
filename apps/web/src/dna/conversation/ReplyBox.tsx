import type { FormEvent, ReactNode, RefObject } from 'react';
import type { ReplyBoxAlert, ReplyBoxStatus } from '../../conversation/useReplyBox.js';
import { Button } from '../ui/buttons/Button.js';
import { Alert } from '../ui/feedback/Alert.js';
import { Textarea } from '../ui/fields/Textarea.js';

export interface ReplyBoxProps {
  /** The visible label of the field, and the name of the form. */
  readonly label: string;
  /** Under the field, read with it: the limit, and for the operator who the person will see. */
  readonly hint: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
  readonly submitLabel: string;
  readonly sendingLabel: string;
  readonly status: ReplyBoxStatus;
  /** What is wrong with the text, under the field (a key-shaped text, too long, empty). */
  readonly fieldError?: string | undefined;
  /** Above the field: a failed send (`role="alert"`) or the limit of the day (`role="status"`). */
  readonly alert?: ReplyBoxAlert | undefined;
  /** Above the field, before the label: a note about the conversation (it is closed, and a new message opens it again). */
  readonly notice?: ReactNode;
  /** Under the field: the fixed line of the support, what is kept, what is recorded - each a `ReplyNote`. */
  readonly notes?: ReactNode;
  readonly textareaRef: RefObject<HTMLTextAreaElement | null>;
}

/**
 * The reply box of both sides (docs/design/support-thread.md): a labelled field, its limit as a hint, the notes of what the writer must
 * know, and the one orange button. **No `maxlength`:** it would cut a pasted text without a word, so the error under the field says the
 * limit instead (rule 24 of docs/design.md). While a send is in flight, and after the limit of the day, the field is read-only and the
 * button says `aria-disabled` - never `disabled`, so the focus stays where it was. A refused send never empties the field.
 */
export const ReplyBox = ({
  label,
  hint,
  value,
  onChange,
  onSubmit,
  submitLabel,
  sendingLabel,
  status,
  fieldError,
  alert,
  notice,
  notes,
  textareaRef,
}: ReplyBoxProps) => {
  const held = status !== 'idle';
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form
      noValidate
      aria-label={label}
      onSubmit={handleSubmit}
      className="flex flex-col gap-(--sp-field) border-t border-line pt-4.5"
    >
      {notice}
      {alert !== undefined && <Alert tone={alert.tone}>{alert.text}</Alert>}
      <Textarea
        ref={textareaRef}
        label={label}
        hint={hint}
        error={fieldError}
        rows={4}
        value={value}
        readOnly={held}
        onChange={(event) => onChange(event.target.value)}
      />
      {notes}
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
        {/* The whole width on a phone, as the sketch draws it; its own width from 560 px. */}
        <Button
          type="submit"
          loading={status === 'sending'}
          disabled={status === 'limit'}
          className="w-full min-[560px]:w-auto min-[560px]:min-w-45"
        >
          {submitLabel}
        </Button>
        {status === 'sending' && (
          <span role="status" className="text-small text-muted">
            {sendingLabel}
          </span>
        )}
      </div>
    </form>
  );
};
