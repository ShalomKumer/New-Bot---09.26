import { useId } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { CheckIcon } from './icons.js';

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'id' | 'className' | 'type'> {
  /** What is being agreed to. May hold links; the whole sentence is the control's name. */
  readonly label: ReactNode;
  readonly error?: string | undefined;
  /**
   * Holds the box while the form it belongs to is being sent. Not `disabled`: a disabled control
   * drops the focus the person is on (pressing Enter on a box submits the form), exactly as a
   * disabled field would - `Input` is `readOnly` for the same reason. It stays focusable and is
   * announced as unavailable (`aria-disabled`); a click or Space is not passed on, so a controlled box
   * stays as it was.
   */
  readonly locked?: boolean;
}

/**
 * A tick box with its sentence beside it - for a statement the person must make, not a setting
 * (those are a `Switch`). It is a real checkbox, so the keyboard, the screen reader and the form all
 * work as they always do; it is only drawn from the site's tokens, because a native box follows the
 * operating system's light/dark choice and not the site's own toggle. Border against the page is the
 * field border (3:1), the tick is `surface` on `accent` (4.5:1) - both pinned by `contrast.test.ts`.
 * A mistake is said under the sentence and marked `aria-invalid`, which is where
 * `useFocusFirstInvalid` looks.
 */
export const Checkbox = ({
  label,
  error,
  locked = false,
  onChange,
  'aria-describedby': describedBy,
  ...rest
}: CheckboxProps) => {
  const id = useId();
  const errorId = `${id}-error`;
  const hasError = error !== undefined && error !== '';
  const describedIds = [hasError ? errorId : undefined, describedBy]
    .filter((value) => value !== undefined)
    .join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-start gap-3">
        <span className="relative mt-0.5 flex size-5 shrink-0">
          <input
            id={id}
            type="checkbox"
            aria-invalid={hasError || undefined}
            aria-disabled={locked || undefined}
            aria-describedby={describedIds === '' ? undefined : describedIds}
            onChange={(event) => {
              // The box is controlled by whoever uses it: a change that is not passed on is undone by React.
              if (!locked) onChange?.(event);
            }}
            className={
              'peer size-5 cursor-pointer appearance-none rounded-md border bg-surface checked:border-accent checked:bg-accent ' +
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
              'aria-disabled:cursor-not-allowed aria-disabled:opacity-50 disabled:cursor-not-allowed disabled:opacity-50 ' +
              (hasError ? 'border-down' : 'border-line-strong')
            }
            {...rest}
          />
          <CheckIcon className="pointer-events-none absolute inset-0 hidden size-5 p-0.5 text-surface peer-checked:block" />
        </span>
        <label
          htmlFor={id}
          className={`text-sm leading-6 ${locked ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
        >
          {label}
        </label>
      </div>
      {hasError && (
        <p id={errorId} className="text-sm text-down">
          {error}
        </p>
      )}
    </div>
  );
};
