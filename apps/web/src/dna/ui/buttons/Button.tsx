import type { ComponentProps } from 'react';
import { Loader2Icon } from '../../icons/icons.js';
import { buttonClassName, type ButtonVariant } from './buttonStyles.js';

export interface ButtonProps extends ComponentProps<'button'> {
  readonly variant?: ButtonVariant;
  /** Unavailable and shows a turning icon while keeping the label, so the width never jumps. */
  readonly loading?: boolean;
}

/**
 * "Unavailable" is `aria-disabled` with the click swallowed, never the `disabled` attribute: a browser may drop the focus of a
 * control that becomes `disabled`, so a keyboard user who presses a button that then goes busy - or is refused - would be left
 * on the page's top. This way focus stays where it was. The click is stopped for a `submit` button too, which is also what keeps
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
  const cursor = loading
    ? 'cursor-progress'
    : unavailable
      ? 'cursor-not-allowed'
      : 'cursor-pointer';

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
      className={buttonClassName(variant, `${cursor} ${className}`)}
      {...rest}
    >
      {loading && <Loader2Icon className="animate-spin" />}
      {children}
    </button>
  );
};
