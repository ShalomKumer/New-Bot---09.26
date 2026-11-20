import type { RefObject } from 'react';
import { inlineLinkClassName } from '../ui/buttons/buttonStyles.js';
import { Alert } from '../ui/feedback/Alert.js';

export interface ErrorSummaryItem {
  /** The key of the field the problem is in; handed back when its link is pressed. */
  readonly field: string;
  /** The line of the summary, with where the problem is ("שלב 2, פריט 1: הפסקה ריקה"). */
  readonly text: string;
}

export interface ErrorSummaryProps {
  /** "יש לתקן לפני השמירה:" */
  readonly title: string;
  readonly items: readonly ErrorSummaryItem[];
  /** Takes the person to the field of a link: the page moves the focus there. */
  readonly onJump: (field: string) => void;
  /** The heading, which takes the focus when a save is refused so that a screen reader starts from the summary. */
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  /** The level of the heading: `2` in a page whose sections are `h2`, `3` where the summary sits inside a section. */
  readonly level?: 2 | 3;
}

/**
 * The list of what is wrong at the end of a long form (docs/design/trading.md, rule 4): each line is a link that takes the focus to its
 * field, and each field is marked in place as well. It is silent as an alert - the page moves the focus to its heading, so the words are
 * read once - and it is a heading with a list, so it can be found by either.
 */
export const ErrorSummary = ({
  title,
  items,
  onJump,
  headingRef,
  level = 2,
}: ErrorSummaryProps) => {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <Alert tone="error" silent>
      <Heading ref={headingRef} tabIndex={-1} className="font-semibold outline-none">
        {title}
      </Heading>
      <ul role="list" className="mt-1 flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.field}>
            <a
              href={`#${item.field}`}
              className={inlineLinkClassName}
              onClick={(event) => {
                // The router would read a bare `#` link as a navigation of its own: the click moves the focus.
                event.preventDefault();
                onJump(item.field);
              }}
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </Alert>
  );
};
