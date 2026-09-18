import { useId, useState } from 'react';
import type { ComponentProps } from 'react';
import { EyeIcon, EyeOffIcon } from './icons.js';

export interface InputProps extends Omit<ComponentProps<'input'>, 'id' | 'className'> {
  readonly label: string;
  readonly error?: string | undefined;
  readonly hint?: string | undefined;
}

// Emails and passwords are Latin text even on a Hebrew page.
const LTR_TYPES = new Set(['email', 'password', 'url']);

export const Input = ({
  label,
  error,
  hint,
  type = 'text',
  dir,
  'aria-describedby': describedBy,
  ...rest
}: InputProps) => {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const [revealed, setRevealed] = useState(false);

  const isPassword = type === 'password';
  const direction = dir ?? (LTR_TYPES.has(type) ? 'ltr' : undefined);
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

      {/* The reveal button sits at the field's own inline end, so it never covers the text. */}
      <div className="relative" dir={direction}>
        <input
          id={id}
          type={isPassword && revealed ? 'text' : type}
          dir={direction}
          aria-invalid={hasError || undefined}
          aria-describedby={describedIds === '' ? undefined : describedIds}
          className={
            'h-11 w-full rounded-xl border bg-white px-4 text-base text-neutral-900 transition-colors ' +
            'placeholder:text-neutral-400 focus:outline-2 focus:outline-offset-0 ' +
            'disabled:cursor-not-allowed disabled:opacity-50 ' +
            'dark:bg-neutral-900 dark:text-neutral-50 dark:placeholder:text-neutral-500 ' +
            (hasError
              ? 'border-red-500 focus:outline-red-500'
              : 'border-neutral-300 focus:outline-blue-600 dark:border-neutral-700') +
            (isPassword ? ' pe-12' : '')
          }
          {...rest}
        />

        {isPassword && (
          <button
            type="button"
            onClick={() => setRevealed((current) => !current)}
            aria-label={revealed ? 'הסתר סיסמה' : 'הצג סיסמה'}
            aria-pressed={revealed}
            className="absolute inset-y-0 end-0 flex w-12 items-center justify-center rounded-e-xl text-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:text-neutral-50"
          >
            {revealed ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        )}
      </div>

      {hasError && (
        <p id={errorId} className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {showHint && (
        <p id={hintId} className="text-sm text-neutral-500 dark:text-neutral-400">
          {hint}
        </p>
      )}
    </div>
  );
};
