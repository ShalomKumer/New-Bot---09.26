import type { ComponentProps } from 'react';

/**
 * Puts everything inside it in the new look (docs/design/foundations.md, ADR-1): the DNA's colours, fonts and focus ring
 * apply only under this element. A page that has been rebuilt is wrapped in one; the old pages are not.
 */
export const DnaRoot = (props: ComponentProps<'div'>) => <div {...props} data-look="dna" />;
