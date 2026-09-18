import type { ComponentProps } from 'react';
import { SpinnerIcon } from './icons.js';

type Variant = 'primary' | 'secondary';

export interface ButtonProps extends ComponentProps<'button'> {
  readonly variant?: Variant;
  /** Disables the button and shows a spinner while keeping the label, so the width never jumps. */
  readonly loading?: boolean;
}

const base =
  'inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-base font-medium transition-colors ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ' +
  'disabled:cursor-not-allowed disabled:opacity-50';

const variants: Record<Variant, string> = {
  primary: 'bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800',
  secondary:
    'border border-neutral-300 bg-transparent text-neutral-900 hover:bg-neutral-100 active:bg-neutral-200 ' +
    'dark:border-neutral-700 dark:text-neutral-50 dark:hover:bg-neutral-800 dark:active:bg-neutral-700',
};

/** For links that should look like buttons (`<Link className={buttonClassName()}>`). */
export const buttonClassName = (variant: Variant = 'primary', className = ''): string =>
  `${base} ${variants[variant]} ${className}`;

export const Button = ({
  variant = 'primary',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) => (
  <button
    type={type}
    disabled={disabled === true || loading}
    aria-busy={loading || undefined}
    className={buttonClassName(variant, className)}
    {...rest}
  >
    {loading && <SpinnerIcon />}
    {children}
  </button>
);
