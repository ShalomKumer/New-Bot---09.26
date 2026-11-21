import { BellIcon } from '../../icons/icons.js';

/** The number as the eye reads it: never wider than three characters, so a large count cannot widen the bar. The words say the real one. */
export const visibleCount = (count: number): string => (count > 99 ? '99+' : String(count));

export interface CountSignProps {
  /** How many; nothing is drawn for 0. */
  readonly count: number;
  /** What the number means, in words, for a screen reader (`lib/signWords.ts`). */
  readonly words: string;
}

/**
 * The sign of something waiting, on a link of the bar (docs/design/support-thread.md, rule 23): a bell, the number and the words. The
 * number is hidden from assistive technology and the words are read in its place, so it is said once; the bell is decoration. It is
 * a bordered pill, never a coloured dot alone, so it does not depend on colour. It is not a live region: it is read when the link is
 * reached, and a change in it is never announced.
 */
export const CountSign = ({ count, words }: CountSignProps) =>
  count === 0 ? null : (
    <>
      {' '}
      <span className="ms-2 inline-flex min-h-6 items-center gap-1 rounded-full border-[1.5px] border-current px-2 text-caption font-semibold">
        <BellIcon className="size-4" />
        <bdi aria-hidden="true" className="num">
          {visibleCount(count)}
        </bdi>
        <span className="sr-only">{words}</span>
      </span>
    </>
  );

/**
 * The same number as a badge on the menu button, where a narrow screen keeps the links: visual only, because the button's own name
 * carries the words (`aria-label`, so it is read once). It sits on the start corner of the button.
 */
export const CountBadge = ({ count }: { readonly count: number }) =>
  count === 0 ? null : (
    <span
      aria-hidden="true"
      className="absolute -start-1.5 -top-1.5 inline-flex min-h-6 min-w-6 items-center justify-center rounded-full border-[1.5px] border-ink bg-surface px-1.5 text-caption font-semibold text-ink"
    >
      <bdi className="num">{visibleCount(count)}</bdi>
    </span>
  );
