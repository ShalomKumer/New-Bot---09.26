import type { ReactNode } from 'react';
import { AlertTriangleIcon } from '../../icons/icons.js';

/**
 * The serious zone (docs/design.md, "The serious zone"): the risk disclosure and anything legal or about money is a plain bordered
 * note in `ink` on the card, with a warning icon, a 2 px edge, and no character, no sticker, no tilt and no tape. Its words are the
 * real text, shown whole. The colour is the page's own ink: the mark is the icon and the edge, never a colour of its own.
 */
export const SeriousNote = ({ children }: { readonly children: ReactNode }) => (
  <div
    role="note"
    className="flex items-start gap-3 rounded-alert border-2 border-ink bg-surface px-4 py-3.5 text-small text-ink"
  >
    <AlertTriangleIcon className="mt-px" />
    <div className="min-w-0">{children}</div>
  </div>
);
