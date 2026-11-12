import type { ComponentProps, ReactNode } from 'react';
import { CheckIcon } from '../../icons/icons.js';
import { FieldError } from './FieldMessages.js';
import { fieldClassName } from './fieldStyles.js';
import { useFieldAria } from './useFieldAria.js';

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'id' | 'className' | 'type'> {
  /** What is being agreed to. May hold links; the whole sentence is the control's name. */
  readonly label: ReactNode;
  readonly error?: string | undefined;
  /**
   * Holds the box while the form it belongs to is being sent. Not `disabled`: a disabled control drops the focus the person is
   * on (pressing Enter on a box submits the form), exactly as a disabled field would - `Input` is `readOnly` for the same
   * reason. It stays focusable and is announced as unavailable (`aria-disabled`); a click or Space is not passed on, so a
   * controlled box stays as it was.
   */
  readonly locked?: boolean;
}

/**
 * A tick box with its sentence beside it - for a statement the person must make, not a setting (those are a `Switch`). It is a
 * real checkbox, so the keyboard, the screen reader and the form all work as they always do; it is only drawn from the site's
 * tokens, because a native box follows the operating system's light/dark choice and not the site's own toggle. The tick is hidden
 * with `visibility`, not with its colour: in Windows' forced-colours mode a tick hidden by colour would show. The row is 44 px
 * high (the box and the sentence each carry 10 px above and below), so it can be pressed. A mistake is said under the sentence
 * and marked `aria-invalid`, which is where the focus lands.
 */
export const Checkbox = ({
  label,
  error,
  locked = false,
  onChange,
  'aria-describedby': describedBy,
  ...rest
}: CheckboxProps) => {
  const aria = useFieldAria({ error, hint: undefined, describedBy });

  return (
    <div className={fieldClassName}>
      <div className="flex items-start gap-3">
        <span className="relative my-2.5 flex size-6 shrink-0">
          <input
            id={aria.id}
            type="checkbox"
            aria-invalid={aria.hasError || undefined}
            aria-disabled={locked || undefined}
            aria-describedby={aria.describedBy}
            onChange={(event) => {
              // The box is controlled by whoever uses it: a change that is not passed on is undone by React.
              if (!locked) onChange?.(event);
            }}
            className={`peer size-6 cursor-pointer appearance-none rounded-check bg-surface checked:border-brand checked:bg-brand aria-disabled:cursor-not-allowed ${
              aria.hasError ? 'border-2 border-down' : 'border-[1.5px] border-line-strong'
            }`}
            {...rest}
          />
          <CheckIcon className="pointer-events-none invisible absolute inset-0 size-6 p-1 text-on-brand peer-checked:visible" />
        </span>
        <label
          htmlFor={aria.id}
          className={`flex-1 py-2.5 text-small leading-6 ${locked ? 'cursor-not-allowed text-muted' : 'cursor-pointer'}`}
        >
          {label}
        </label>
      </div>
      {aria.hasError && <FieldError id={aria.errorId}>{error}</FieldError>}
    </div>
  );
};
