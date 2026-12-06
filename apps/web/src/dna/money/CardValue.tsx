import type { ReactNode } from 'react';
import { NOT_YET } from '../../lib/money/amountWords.js';

/** One value of a `NumberCard`, at the size of the numbers of the home (the title size, Rubik, never Suez One: rule 9 of docs/design/home.md). */
export const CardValue = ({ children }: { readonly children: ReactNode }) => (
  <p className="text-section leading-tight font-semibold sm:text-title">{children}</p>
);

/** The value of a number that has not happened yet: the words, never 0 (rule 25 of docs/design/data-pages.md). */
export const NotYet = () => (
  <p className="text-section leading-tight font-semibold text-muted">{NOT_YET}</p>
);
