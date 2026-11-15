import type { ReactNode } from 'react';

/**
 * The address a page is acting on, standing out so that a mistyped one is seen at a glance (docs/design/auth.md, rule 5): bold, left to
 * right inside the Hebrew sentence, on the soft butter highlight, in the fixed dark ink (9.4:1 and above on butter, in both themes).
 */
export const Address = ({ children }: { readonly children: ReactNode }) => (
  <bdi dir="ltr" className="rounded-sm bg-butter px-1.5 py-0.5 font-semibold text-fixed-ink">
    {children}
  </bdi>
);
