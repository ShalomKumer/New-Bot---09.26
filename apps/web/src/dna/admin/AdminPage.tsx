import type { ReactNode } from 'react';
import { PageShell } from '../shell/PageShell.js';

export interface AdminPageProps {
  /** The page's title: its `h1`, the tab and the history. */
  readonly title: string;
  /** Above the title: the way back to the list (one person's page). */
  readonly back?: ReactNode;
  readonly children: ReactNode;
}

/**
 * The frame of the operator's screens: the shell, an optional way back, the title, and the content in one column with the gap the
 * sketches use. The operator's screens are clean cards with no character and no sticker (docs/design.md, rules 2 and 14). The title is
 * focusable, for `RouteFocus` and for a page that puts the focus back on it.
 */
export const AdminPage = ({ title, back, children }: AdminPageProps) => (
  <PageShell title={title}>
    <div className="flex w-full flex-col gap-5.5 pb-8">
      {back}
      <h1 tabIndex={-1} className="font-display text-display outline-none">
        {title}
      </h1>
      {children}
    </div>
  </PageShell>
);
