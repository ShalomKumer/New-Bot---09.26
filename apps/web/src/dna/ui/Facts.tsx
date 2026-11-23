import type { ReactNode } from 'react';
import { BreakableText } from './BreakableText.js';

/** A list of facts: a term and what it is, one pair under another. */
export const Facts = ({ children }: { readonly children: ReactNode }) => (
  <dl className="flex flex-col gap-3">{children}</dl>
);

/**
 * One pair of a `Facts` list: the term, then its value beside it from 640 px up. A value that is Latin text (an address, an id) goes
 * left to right: an address may break only after its `@`, and any text only as a last resort, when it alone is wider than the line
 * (never mid-word just because the line is full). A value that is a whole note (the documents that are not accepted) or a long Latin
 * value (an address, an id) takes the row to itself: `stacked` keeps the term above it at every width, so the value is as wide as the
 * card and does not wrap in a narrow column.
 */
export const Fact = ({
  term,
  ltr = false,
  stacked = false,
  children,
}: {
  readonly term: string;
  readonly ltr?: boolean;
  readonly stacked?: boolean;
  readonly children: ReactNode;
}) => (
  <div className={`flex flex-col ${stacked ? 'gap-1.5' : 'gap-0.5 sm:flex-row sm:gap-4'}`}>
    <dt className={`shrink-0 text-small text-muted ${stacked ? '' : 'sm:w-40'}`}>{term}</dt>
    <dd
      className={`min-w-0 break-words ${ltr && stacked ? 'max-w-full self-start' : ''}`}
      dir={ltr ? 'ltr' : undefined}
    >
      <span className={ltr ? 'inline-block text-start [overflow-wrap:anywhere]' : undefined}>
        {ltr && typeof children === 'string' ? <BreakableText>{children}</BreakableText> : children}
      </span>
    </dd>
  </div>
);
