import type { ReactNode } from 'react';
import { Card } from '../ui/surfaces/Card.js';
import { PageShell } from './PageShell.js';

export interface CardPageProps {
  /** The page's heading: the one `h1`, in the display face. */
  readonly title: string;
  readonly children: ReactNode;
}

/**
 * A form page that has no character: the clean card in the middle, 448 px wide at most, under the shell (the acceptance page of
 * docs/design/legal.md, round 3; the system pages and the account's small pages are the same card). It is `SignInCard` without Or:
 * so it has no room above it for a head, and it does not arrive with the spring, which belongs to the character and the card
 * together (rule 3 of docs/design/auth.md). A page of law or of money has no character (docs/design.md, "The serious zone").
 */
export const CardPage = ({ title, children }: CardPageProps) => (
  <PageShell title={title}>
    <Card className="mx-auto w-full max-w-md">
      {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
      <h1 tabIndex={-1} className="font-display text-title outline-none">
        {title}
      </h1>
      {children}
    </Card>
  </PageShell>
);
