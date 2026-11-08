import type { ReactNode } from 'react';

/** A titled block of a page, in a card: the operator's pages are made of these. */
export const Section = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) => (
  <section className="flex flex-col gap-3 rounded-xl border border-line p-4">
    <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
    {children}
  </section>
);
