import type { ComponentProps } from 'react';

type Fill = 'butter' | 'sky' | 'paper';

export interface StickerProps extends ComponentProps<'div'> {
  /**
   * The paper: butter (default), sky, or the sticker paper (white in light, a softer grey-green in dark: `--color-sticker-paper`).
   * The text on it is always the fixed dark ink, never the theme's.
   */
  readonly fill?: Fill;
  /** Which way it leans, at most 1.2 degrees (the user's limit for the home page's cards). */
  readonly tilt?: 'start' | 'end';
}

const fills: Record<Fill, string> = {
  butter: 'bg-butter',
  sky: 'bg-sky',
  paper: 'bg-sticker-paper',
};

// The tape is a strip of sky (or butter on a sky sticker) across the top edge, placed with physical offsets: a strip centred
// with a logical offset would not mirror, and a piece of tape does not know which way the page reads.
const tapes: Record<Fill, string> = {
  butter: 'before:bg-sky/80',
  sky: 'before:bg-butter/80',
  paper: 'before:bg-sky/80',
};

// The fill is the same in both themes, so what is drawn on it cannot take the theme's ink: in dark the ink is light, and a link
// (the theme's green) or the focus ring (the ink) on butter measured 1.05:1 and 1.4:1 - on sky even a light-theme link is 4.08:1.
// Inside a sticker the ink, the link and the muted text are the fixed dark ink (the link is told from the text by its underline,
// the muted line by its size and weight): the muted colour of the theme is 4.4:1 on butter in light and about 1.5:1 in dark.
const inkOnPaper =
  '[--color-ink:var(--color-fixed-ink)] [--color-link:var(--color-fixed-ink)] [--color-muted:var(--color-fixed-ink)]';

/**
 * The sticker (docs/design.md, "Two kinds of card"): borderless, tilted a little, with a strip of tape on top, and straightening
 * when the pointer is over it or the focus is inside. Only for marketing, onboarding, guides and empty states - a form, a table
 * and anything with money in it is a clean `Card`, straight. The fill never changes with the theme, so its ink stays readable.
 */
export const Sticker = ({
  fill = 'butter',
  tilt = 'start',
  className = '',
  ...rest
}: StickerProps) => (
  <div
    className={`${inkOnPaper} relative flex min-w-0 flex-col gap-(--sp-stack) rounded-sticker p-(--sp-card) text-fixed-ink shadow-(--sh-sticker) transition-[rotate,translate] duration-(--dur-slow) ease-spring hover:translate-y-[-3px] hover:rotate-0 focus-within:translate-y-[-3px] focus-within:rotate-0 before:absolute before:-top-[11px] before:left-[26px] before:h-[22px] before:w-[70px] before:-rotate-[5deg] before:rounded-[2px] ${
      fills[fill]
    } ${tapes[fill]} ${tilt === 'start' ? '-rotate-[1.2deg]' : 'rotate-[1.2deg]'} ${className}`.trim()}
    {...rest}
  />
);
