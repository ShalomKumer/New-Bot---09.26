import type { ReactNode } from 'react';

/** One line of a `<dl>`: a term and what it is, side by side from `sm` up. */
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
    <dt className="shrink-0 text-sm text-ink-muted sm:w-40">{term}</dt>
    <dd className="min-w-0 break-all" dir={ltr ? 'ltr' : undefined}>
      <span className={ltr ? 'inline-block text-start' : undefined}>{children}</span>
    </dd>
  </div>
);
