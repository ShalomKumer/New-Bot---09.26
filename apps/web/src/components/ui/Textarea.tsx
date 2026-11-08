import { useId } from 'react';
import type { ComponentProps } from 'react';

export interface TextareaProps extends Omit<ComponentProps<'textarea'>, 'id' | 'className'> {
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
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;

  const hasError = error !== undefined && error !== '';
  const showHint = !hasError && hint !== undefined;
  const describedIds = [hasError ? errorId : undefined, showHint ? hintId : undefined, describedBy]
    .filter((value) => value !== undefined)
    .join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>

      <textarea
        id={id}
        rows={rows}
        aria-invalid={hasError || undefined}
        aria-describedby={describedIds === '' ? undefined : describedIds}
        className={
          'w-full resize-y rounded-xl border bg-surface px-4 py-3 text-base text-ink transition-colors ' +
          'placeholder:text-ink-muted focus:outline-2 focus:outline-offset-0 ' +
          'disabled:cursor-not-allowed disabled:opacity-50 read-only:cursor-not-allowed read-only:opacity-50 ' +
          (hasError ? 'border-down focus:outline-down' : 'border-line-strong focus:outline-accent')
        }
        {...rest}
      />

      {hasError && (
        <p id={errorId} className="text-sm text-down">
          {error}
        </p>
      )}
      {showHint && (
        <p id={hintId} className="text-sm text-ink-muted">
          {hint}
        </p>
      )}
    </div>
  );
};
