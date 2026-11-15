import type { ComponentProps } from 'react';

/** The width of an icon's lines on its 24 px grid (docs/design.md, "Icons"): tuned here once, for the whole site, to sit with Rubik. */
export const STROKE_WIDTH = 2;

export interface IconProps extends Omit<ComponentProps<'svg'>, 'children'> {
  /** Flips the icon in a right-to-left page: the ones that point a way (back, sign out, a link that leaves the site). */
  readonly mirrored?: boolean;
}

/** Whether the caller gave the icon a size of its own (two `size-*` classes on one element would fight over the order of the CSS). */
const hasSize = (className: string): boolean => /(^|\s)(\w+:)*size-/.test(className);

/**
 * The drawing of every icon: Tabler's outline frame (24 px grid, round lines, the colour of the text around it) around the
 * path data of one icon. It is decoration beside a word, so it is hidden from assistive technology; a button that has an icon
 * and no word gets its name from the button, not from the icon (iron rule A4). The size follows the text (1.25 em).
 */
export const Icon = ({
  paths,
  mirrored = false,
  className = '',
  ...rest
}: IconProps & { readonly paths: readonly string[] }) => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={STROKE_WIDTH}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className={`${hasSize(className) ? '' : 'size-[1.25em]'} shrink-0 ${mirrored ? 'rtl:-scale-x-100' : ''} ${className}`
      .replace(/\s+/g, ' ')
      .trim()}
    {...rest}
  >
    {paths.map((d) => (
      <path key={d} d={d} />
    ))}
  </svg>
);
