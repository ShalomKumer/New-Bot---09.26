import type { ComponentProps } from 'react';
import { FieldError, FieldHint } from './FieldMessages.js';
import { controlClassName, fieldClassName, labelClassName } from './fieldStyles.js';
import { useFieldAria } from './useFieldAria.js';

export interface SelectProps extends Omit<ComponentProps<'select'>, 'id' | 'className'> {
  readonly label: string;
  /** What is wrong with the choice; shown under the field and read with it. */
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
  /**
   * Holds the choice while the form it belongs to is being sent. A select cannot be `readOnly`, and `disabled` would drop the
   * focus, so it says `aria-disabled` and two listeners keep it shut: the pointer does not open it, and no key but Tab acts on
   * it (rule 16 of docs/design.md). It stays focusable and a change is not passed on.
   */
  readonly locked?: boolean;
}

/** A labelled native `<select>`, in the same shape as `Input`. Pass the `<option>`s as children. */
export const Select = ({
  label,
  error,
  hint,
  locked = false,
  children,
  onChange,
  onMouseDown,
  onKeyDown,
  'aria-describedby': describedBy,
  ...rest
}: SelectProps) => {
  const aria = useFieldAria({ error, hint, describedBy });

  return (
    <div className={fieldClassName}>
      <label htmlFor={aria.id} className={labelClassName}>
        {label}
      </label>
      <select
        id={aria.id}
        aria-invalid={aria.hasError || undefined}
        aria-disabled={locked || undefined}
        aria-describedby={aria.describedBy}
        className={controlClassName(
          aria.hasError,
          `h-(--h-control) px-4 ${locked ? 'cursor-not-allowed bg-surface-2' : 'cursor-pointer'}`,
          { holdable: false },
        )}
        onChange={(event) => {
          if (!locked) onChange?.(event);
        }}
        onMouseDown={(event) => {
          if (locked) event.preventDefault();
          else onMouseDown?.(event);
        }}
        onKeyDown={(event) => {
          // Tab must still leave the select; any other key would open it or change its value.
          if (locked && event.key !== 'Tab') event.preventDefault();
          else onKeyDown?.(event);
        }}
        {...rest}
      >
        {children}
      </select>
      {aria.hasHint && <FieldHint id={aria.hintId}>{hint}</FieldHint>}
      {aria.hasError && <FieldError id={aria.errorId}>{error}</FieldError>}
    </div>
  );
};
