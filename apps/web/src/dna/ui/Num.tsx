import type { ReactNode } from 'react';

/**
 * A number in Hebrew text (rule 17 of docs/design.md): left to right and isolated from the words around it, with figures that line
 * up. The rules are in `tokens.css` under `.num`; a page with no real data shows no amount and no result (H1).
 */
export const Num = ({ children }: { readonly children: ReactNode }) => (
  <bdi className="num">{children}</bdi>
);
