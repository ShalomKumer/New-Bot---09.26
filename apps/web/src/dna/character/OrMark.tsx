import { OrDrawing } from './OrDrawing.js';

/**
 * Or's small mark: 44 px wide, bare, in the theme's own colours, calm and still (docs/design.md, "The character"). It is
 * decoration beside the site's name in the header and the footer, so it is hidden from assistive technology; the link it sits
 * in has its name from the words.
 */
export const OrMark = ({ className = '' }: { readonly className?: string }) => (
  <span aria-hidden="true" data-or="mark" className={`block w-11 shrink-0 ${className}`.trim()}>
    <OrDrawing variant="mark" />
  </span>
);
