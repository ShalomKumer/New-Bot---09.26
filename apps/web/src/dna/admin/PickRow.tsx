import type { ReactNode } from 'react';

/**
 * How a row of a list with a panel looks (rule 18 of docs/design.md): the whole row is one target, 64 px high at least, and the chosen
 * one has a thick edge at its start and a soft fill - the edge is the sign, the fill only helps. In forced colours (Windows high contrast)
 * a transparent border is drawn like any other, so the rows that are not chosen give their edge up and keep their padding: only the chosen
 * one has an edge there. The focus ring is drawn inside the row,
 * because the card cuts anything outside it. A row that is a link (the phone's) wears the same classes.
 */
export const rowClassName = (selected = false): string =>
  `flex min-h-16 w-full flex-col gap-1.5 border-s-4 px-5 py-3.5 text-start text-ink no-underline focus-visible:outline-offset-[-4px] ${
    selected
      ? 'border-s-brand bg-surface-2'
      : 'border-s-transparent hover:bg-surface-2 forced-colors:border-s-0 forced-colors:ps-6'
  }`;

export interface PickRowProps {
  /** On the button, so the focus can come back to the row that was chosen. */
  readonly id: string;
  readonly selected: boolean;
  /** The id of the panel this row fills: the row says what it controls. */
  readonly controls: string;
  readonly onPick: () => void;
  /** Words only (spans): a button holds no list and no heading. */
  readonly children: ReactNode;
}

/**
 * One row of a list with a panel beside it, on a wide screen: a button that chooses the record the panel shows. The chosen one says
 * `aria-current="true"` and which panel it controls.
 */
export const PickRow = ({ id, selected, controls, onPick, children }: PickRowProps) => (
  <li>
    <button
      id={id}
      type="button"
      aria-current={selected ? 'true' : undefined}
      aria-controls={controls}
      onClick={onPick}
      className={`cursor-pointer ${rowClassName(selected)}`}
    >
      {children}
    </button>
  </li>
);
