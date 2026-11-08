import type { ComponentProps } from 'react';
import { SpinnerIcon } from '../icons.js';

type Variant = 'primary' | 'secondary';

export interface ButtonProps extends ComponentProps<'button'> {
  readonly variant?: Variant;
  /** Unavailable and shows a spinner while keeping the label, so the width never jumps. */
  readonly loading?: boolean;
}

// Pills, not rounded rectangles - see docs/design.md.
const base =
  'inline-flex h-11 items-center justify-center gap-2 rounded-full px-6 text-base font-medium tracking-tight ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ' +
  'aria-disabled:cursor-not-allowed aria-disabled:opacity-50';

// Each variant pins the unavailable look against its own hover/active rules with compound variants -
// their higher specificity wins over a plain hover:/active: rule regardless of generation order.
const variants: Record<Variant, string> = {
  // `text-surface` is white on the light accent (4.7:1) and black on the brighter dark accent
  // (5.8:1); a literal white would be 3.7:1 there. Hover and pressed swap the fill for its own
  // tokens - never an opacity, which blends the fill toward the page and drops the label under
  // 4.5:1 - and each is further from the label than the last (the measurements: docs/design.md).
  primary:
    'bg-accent text-surface transition-[opacity,background-color] hover:bg-accent-hover active:bg-accent-active ' +
    'aria-disabled:hover:bg-accent aria-disabled:active:bg-accent',
  secondary:
    'border border-line bg-transparent text-ink transition-opacity hover:bg-surface-secondary active:opacity-70 ' +
    'aria-disabled:hover:opacity-50 aria-disabled:active:opacity-50',
};

/** For links that should look like buttons (`<Link className={buttonClassName()}>`). */
export const buttonClassName = (variant: Variant = 'primary', className = ''): string =>
  `${base} ${variants[variant]} ${className}`;

/**
 * "Unavailable" is `aria-disabled` with the click swallowed, never the `disabled` attribute: a
 * browser may drop the focus of a control that becomes `disabled`, so a keyboard user who presses
 * a button that then goes busy - or is refused - would be left on the page's top. This way focus
 * stays where it was. The click is stopped for a `submit` button too, which is also what keeps
 * Enter inside a field from submitting the form a second time while the first is in flight.
 */
export const Button = ({
  variant = 'primary',
  loading = false,
  disabled,
  className = '',
  type = 'button',
  onClick,
  children,
  ...rest
}: ButtonProps) => {
  const unavailable = disabled === true || loading;

  return (
    <button
      type={type}
      aria-disabled={unavailable || undefined}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (unavailable) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={buttonClassName(variant, className)}
      {...rest}
    >
      {loading && <SpinnerIcon />}
      {children}
    </button>
  );
};
