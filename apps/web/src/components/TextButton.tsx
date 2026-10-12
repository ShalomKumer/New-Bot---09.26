import type { ComponentProps } from 'react';

type Tone = 'accent' | 'danger';

export interface TextButtonProps extends ComponentProps<'button'> {
  readonly tone?: Tone;
}

const tones: Record<Tone, string> = {
  accent: 'text-accent',
  danger: 'text-down',
};

/**
 * A quiet inline action ("שינוי שם", "מחיקה"). The padding is the point: bare text is ~20px
 * tall, too small to tap; this is 44px - the height of the pill buttons - and neighbours do not
 * overlap. Pull the first one in line with the text around it with a negative start margin
 * (`-ms-3`). `aria-disabled` dims it without taking it out of the tab order, like `Button`.
 */
export const TextButton = ({
  tone = 'accent',
  type = 'button',
  className = '',
  ...rest
}: TextButtonProps) => (
  <button
    type={type}
    className={`inline-flex h-11 items-center rounded-full px-3 text-sm font-medium tracking-tight underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent disabled:opacity-50 aria-disabled:opacity-50 ${tones[tone]} ${className}`}
    {...rest}
  />
);
