import type { ComponentProps } from 'react';

type Element = 'div' | 'section' | 'article' | 'aside';

export interface CardProps extends ComponentProps<'div'> {
  /** The element, when the card is a region of its own (`section` with a heading, `aside`). */
  readonly as?: Element;
}

/**
 * The clean card (docs/design.md, "Two kinds of card"): white, a thin border, a soft shadow, always straight. Forms, data and
 * money live on it - a sticker never holds them (rule 1). 28 px of padding, 18 px between its parts, a 14 px corner.
 */
export const Card = ({ as: Tag = 'div', className = '', ...rest }: CardProps) => (
  <Tag
    className={`flex min-w-0 flex-col gap-(--sp-stack) rounded-card border border-line bg-surface p-(--sp-card) shadow-(--sh-card) ${className}`.trim()}
    {...rest}
  />
);
