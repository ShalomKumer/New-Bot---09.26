import type { ReactNode } from 'react';

export interface NumberCardProps {
  /** The words on top: what the number is. */
  readonly label: string;
  /** The value or values, each one a `CardValue` or a `NotYet`: a card of money says its coin with every figure. */
  readonly children: ReactNode;
  /**
   * How the number was made: when it was read, what it leaves out (rule 25 of docs/design/data-pages.md). A card of money has at least one
   * line of this, so the number is never alone.
   */
  readonly notes: readonly ReactNode[];
  /** The edge of the card is dark: the number needs a look. The notes say why, so the edge is never the only sign. */
  readonly attention?: boolean;
  /** The id of a note elsewhere on the page that qualifies this number (the orders whose outcome the site never learned). */
  readonly describedBy?: string | undefined;
}

/**
 * The card of one number of money (rule 25 of docs/design/data-pages.md): a label, the value with its coin, and the notes that say how it was
 * made. The same card is the bot page's and the home's, so money says the same things in both. It is a list item: `NumberCards` is the list.
 */
export const NumberCard = ({
  label,
  children,
  notes,
  attention = false,
  describedBy,
}: NumberCardProps) => (
  <li
    aria-describedby={describedBy}
    className={`flex min-w-0 flex-col gap-2 rounded-card bg-surface px-4 py-3.5 shadow-(--sh-card) ${
      attention ? 'border-2 border-ink' : 'border border-line'
    }`}
  >
    <p className="text-small text-muted">{label}</p>
    <div className="flex flex-col gap-1.5">{children}</div>
    {notes.map((note, index) => (
      // The notes of a card never change order or number while it is shown, so the index is a stable key.
      <p key={index} className="text-small text-muted">
        {note}
      </p>
    ))}
  </li>
);
