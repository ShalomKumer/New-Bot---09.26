import type { ComponentProps } from 'react';
import { FieldError, FieldHint } from './FieldMessages.js';
import { controlClassName, fieldClassName, labelClassName } from './fieldStyles.js';
import { useFieldAria } from './useFieldAria.js';

/** No `maxLength`: a text box never cuts what is pasted - the error under the field says the limit (rule 24 of docs/design.md). */
export interface TextareaProps extends Omit<
  ComponentProps<'textarea'>,
  'id' | 'className' | 'maxLength'
> {
  readonly label: string;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
}

/** A longer text, several lines: the same label, hint and error as `Input`, so a form reads alike. */
export const Textarea = ({
  label,
  error,
  hint,
  rows = 5,
  'aria-describedby': describedBy,
  ...rest
}: TextareaProps) => {
  const aria = useFieldAria({ error, hint, describedBy });

  return (
    <div className={fieldClassName}>
      <label htmlFor={aria.id} className={labelClassName}>
        {label}
      </label>

      <textarea
        id={aria.id}
        rows={rows}
        aria-invalid={aria.hasError || undefined}
        aria-describedby={aria.describedBy}
        className={controlClassName(aria.hasError, 'resize-y px-4 py-3')}
        {...rest}
      />

      {aria.hasHint && <FieldHint id={aria.hintId}>{hint}</FieldHint>}
      {aria.hasError && <FieldError id={aria.errorId}>{error}</FieldError>}
    </div>
  );
};
