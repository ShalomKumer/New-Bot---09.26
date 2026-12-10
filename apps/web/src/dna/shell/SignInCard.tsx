import { useRef, type ReactNode } from 'react';
import { OrPeek, type OrPeekProps } from '../character/OrPeek.js';
import { OR_ROOM } from '../character/orRoom.js';
import { Card } from '../ui/surfaces/Card.js';

export interface SignInCardProps extends Omit<OrPeekProps, 'scope'> {
  /** The page's heading: the one `h1`, in the display face. */
  readonly title: string;
  readonly children: ReactNode;
}

/**
 * The one clean, straight card in the middle of a sign-in page, 448 px wide at most, with Or peeking over
 * its top edge at the end (docs/design/auth.md, round 1, and rules 1 to 3). The room for the head is above it, 202 px (168 on a narrow
 * screen), so the page starts about 90 px lower than a page without the character. The card and Or arrive together, when the page
 * arrives, and never move for a click inside it; the card never fades on its own, so Or is never seen whole.
 */
export const SignInCard = ({ title, children, ...or }: SignInCardProps) => {
  const card = useRef<HTMLDivElement>(null);

  return (
    <div className={`page-arrive mx-auto w-full max-w-md ${OR_ROOM}`}>
      <Card ref={card} className="relative">
        <OrPeek scope={card} {...or} />
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className="font-display text-title outline-none">
          {title}
        </h1>
        {children}
      </Card>
    </div>
  );
};
