import type { ReactNode } from 'react';

/** A list of facts: a term and what it is, one pair under another. */
export const Facts = ({ children }: { readonly children: ReactNode }) => (
  <dl className="flex flex-col gap-3">{children}</dl>
);

/** One pair of a `Facts` list: the term, then its value beside it from 640 px up. A value that is Latin text (an address, an id) goes left to right. */
export const Fact = ({
  term,
  ltr = false,
  children,
}: {
  readonly term: string;
  readonly ltr?: boolean;
  readonly children: ReactNode;
}) => (
  <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
    <dt className="shrink-0 text-small text-muted sm:w-40">{term}</dt>
    <dd className="min-w-0 break-words" dir={ltr ? 'ltr' : undefined}>
      <span className={ltr ? 'inline-block break-all text-start' : undefined}>{children}</span>
    </dd>
  </div>
);
