import type { ReactNode } from 'react';

export interface RowsCardProps {
  /** What the list is, for a screen reader (a list has no heading of its own here). */
  readonly label: string;
  /** The rows: `li` elements. */
  readonly children: ReactNode;
}

/**
 * A list as the rows of one card (docs/design/admin.md, "The rules these pages set", rules 1 and 2): a thin line between the rows and
 * the corners cut to the card, the way the strategies' list is drawn. The people, the messages and the entries of the log are rows in it.
 */
export const RowsCard = ({ label, children }: RowsCardProps) => (
  <ul
    role="list"
    aria-label={label}
    className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-(--sh-card)"
  >
    {children}
  </ul>
);
