import { useState } from 'react';
import type { ComponentProps } from 'react';
import { EyeIcon, EyeOffIcon } from '../../icons/icons.js';
import { FieldError, FieldHint } from './FieldMessages.js';
import { controlClassName, fieldClassName, labelClassName } from './fieldStyles.js';
import { useFieldAria } from './useFieldAria.js';

/** No `maxLength`: a text box never cuts what is pasted - the error under the field says the limit (rule 24 of docs/design.md). */
export interface InputProps extends Omit<
  ComponentProps<'input'>,
  'id' | 'className' | 'maxLength'
> {
  readonly label: string;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  /** More classes for the box itself, for a field that must look like what it takes (a code: large, spaced digits). */
  readonly inputClassName?: string | undefined;
}

// Emails and passwords are Latin text even on a Hebrew page.
const LTR_TYPES = new Set(['email', 'password', 'url']);

/**
 * A labelled text field with its hint and its error; an email, a password and a link are written left to right, and a password
 * can be shown. A form that is sending holds its fields with `readOnly`, not `disabled`, so the field keeps the focus.
 */
export const Input = ({
  label,
  error,
  hint,
  type = 'text',
  dir,
  inputClassName = '',
  'aria-describedby': describedBy,
  ...rest
}: InputProps) => {
  const aria = useFieldAria({ error, hint, describedBy });
  const [revealed, setRevealed] = useState(false);

  const isPassword = type === 'password';
  const direction = dir ?? (LTR_TYPES.has(type) ? 'ltr' : undefined);

  return (
    <div className={fieldClassName}>
      <label htmlFor={aria.id} className={labelClassName}>
        {label}
      </label>

      {/* The reveal button sits at the field's own end, so it never covers the text. */}
      <div className="relative" dir={direction}>
        <input
          id={aria.id}
          type={isPassword && revealed ? 'text' : type}
          dir={direction}
          aria-invalid={aria.hasError || undefined}
          aria-describedby={aria.describedBy}
          className={controlClassName(
            aria.hasError,
            `h-(--h-control) px-4${isPassword ? ' pe-14' : ''} ${inputClassName}`.trim(),
          )}
          {...rest}
        />

        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            aria-label={revealed ? 'הסתר סיסמה' : 'הצג סיסמה'}
            className="absolute end-0.75 top-1/2 flex size-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[calc(var(--radius-field)-2px)] text-muted transition-colors duration-(--dur-fast) hover:bg-surface-2 hover:text-ink"
          >
            {revealed ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        )}
      </div>

      {aria.hasHint && <FieldHint id={aria.hintId}>{hint}</FieldHint>}
      {aria.hasError && <FieldError id={aria.errorId}>{error}</FieldError>}
    </div>
  );
};
