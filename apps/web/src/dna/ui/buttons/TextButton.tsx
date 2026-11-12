import type { ComponentProps } from 'react';
import { textActionClassName, type TextActionTone } from './buttonStyles.js';

export interface TextButtonProps extends ComponentProps<'button'> {
  readonly tone?: TextActionTone;
}

/**
 * A quiet inline action that is a word, not a pill ("שינוי שם", "מחיקה"). Pull the first one in line with the text around it with a
 * negative start margin (`-ms-2.5`). `aria-disabled` mutes it without taking it out of the tab order, like `Button`; the click of an
 * unavailable one is swallowed.
 */
export const TextButton = ({
  tone = 'link',
  type = 'button',
  className = '',
  onClick,
  ...rest
}: TextButtonProps) => (
  <button
    type={type}
    className={textActionClassName(tone, className)}
    onClick={(event) => {
      if (rest['aria-disabled'] === true || rest['aria-disabled'] === 'true') {
        event.preventDefault();
        return;
      }
      onClick?.(event);
    }}
    {...rest}
  />
);
