import { useId } from 'react';
import type { ComponentProps } from 'react';

export interface SelectProps extends Omit<ComponentProps<'select'>, 'id' | 'className'> {
  readonly label: string;
  /** What is wrong with the choice; shown under the field and read with it. */
  readonly error?: string | undefined;
}

/** A labelled native `<select>`, in the same shape as `Input`. Pass the `<option>`s as children. */
export const Select = ({
  label,
  error,
  children,
  'aria-describedby': describedBy,
  ...rest
}: SelectProps) => {
  const id = useId();
  const errorId = `${id}-error`;
  const hasError = error !== undefined && error !== '';
  const describedIds = [hasError ? errorId : undefined, describedBy]
    .filter((value) => value !== undefined)
    .join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={hasError || undefined}
        aria-describedby={describedIds === '' ? undefined : describedIds}
        className={
          'h-11 w-full rounded-xl border bg-surface px-4 text-base text-ink transition-colors focus:outline-2 focus:outline-offset-0 disabled:cursor-not-allowed disabled:opacity-50 ' +
          (hasError ? 'border-down focus:outline-down' : 'border-line-strong focus:outline-accent')
        }
        {...rest}
      >
        {children}
      </select>
      {hasError && (
        <p id={errorId} className="text-sm text-down">
          {error}
        </p>
      )}
    </div>
  );
};
