import { useId } from 'react';
import type { ComponentProps, ReactNode } from 'react';

export interface CheckboxProps extends Omit<ComponentProps<'input'>, 'id' | 'className' | 'type'> {
  /** What is being agreed to. May hold links; the whole sentence is the control's name. */
  readonly label: ReactNode;
  readonly error?: string | undefined;
}

/**
 * A tick box with its sentence beside it - for a statement the person must make, not a setting
 * (those are a `Switch`). The native control, so the keyboard, the screen reader and the form all
 * work as they always do; it only takes the site's colours. A mistake is said under the sentence and
 * marked `aria-invalid`, which is where `useFocusFirstInvalid` looks.
 */
export const Checkbox = ({
  label,
  error,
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
        <input
          id={id}
          type="checkbox"
          aria-invalid={hasError || undefined}
          aria-describedby={describedIds === '' ? undefined : describedIds}
          className="mt-0.5 size-5 shrink-0 cursor-pointer accent-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50"
          {...rest}
        />
        <label htmlFor={id} className="cursor-pointer text-sm leading-6">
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
