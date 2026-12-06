import type { ReactNode } from 'react';

export interface NumberCardsProps {
  /** What the group is, for a screen reader ("the numbers of the bot"). */
  readonly label: string;
  /** How many fit in a row from 720 px; two by two on a phone, whatever the count. */
  readonly columns: 2 | 3 | 4;
  /** `NumberCard`s. */
  readonly children: ReactNode;
}

const COLUMNS: Record<NumberCardsProps['columns'], string> = {
  2: 'min-[720px]:grid-cols-2',
  3: 'min-[720px]:grid-cols-3',
  4: 'min-[720px]:grid-cols-4',
};

/** A group of `NumberCard`s: one list, one column on a phone and a row of them from 720 px (the stats of the home use the same width). */
export const NumberCards = ({ label, columns, children }: NumberCardsProps) => (
  <ul role="list" aria-label={label} className={`grid grid-cols-1 gap-3 ${COLUMNS[columns]}`}>
    {children}
  </ul>
);
