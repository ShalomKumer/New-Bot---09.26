import { useRef, type ReactNode } from 'react';
import { OrPeek, type OrPeekProps } from '../character/OrPeek.js';
import { OR_ROOM } from '../character/orRoom.js';
import { Card } from '../ui/surfaces/Card.js';

/**
 * The two sizes of the card. `form` is the sign-in pages' (448 px, the heading in title size). `gate` is the home page of a visitor
 * (640 px, the heading in display size: it is the site's name, the page's first words - docs/design/home.md, round 1). The card is
 * the same card and Or is the same Or; only the width and the heading move together, so they cannot be set apart. Whole class names,
 * so that Tailwind finds them here.
 */
const SIZES = {
  form: { width: 'max-w-md', heading: 'text-title' },
  gate: { width: 'max-w-[640px]', heading: 'text-display' },
} as const;

export interface SignInCardProps extends Omit<OrPeekProps, 'scope'> {
  /** The page's heading: the one `h1`, in the display face. */
  readonly title: string;
  /** `form` (the default) is the sign-in pages' card; `gate` is the wider one of the home page's visitor. */
  readonly size?: keyof typeof SIZES;
  readonly children: ReactNode;
}

/**
 * The one clean, straight card in the middle of a sign-in page, 448 px wide at most (640 for the `gate` size), with Or peeking over
 * its top edge at the end (docs/design/auth.md, round 1, and rules 1 to 3). The room for the head is above it, 202 px (168 on a narrow
 * screen), so the page starts about 90 px lower than a page without the character. The card and Or arrive together, when the page
 * arrives, and never move for a click inside it; the card never fades on its own, so Or is never seen whole.
 */
export const SignInCard = ({ title, size = 'form', children, ...or }: SignInCardProps) => {
  const card = useRef<HTMLDivElement>(null);
  const { width, heading } = SIZES[size];

  return (
    <div className={`page-arrive mx-auto w-full ${width} ${OR_ROOM}`}>
      <Card ref={card} className="relative">
        <OrPeek scope={card} {...or} />
        {/* Focusable for `RouteFocus`, which lands here after a client-side route change. */}
        <h1 tabIndex={-1} className={`font-display ${heading} outline-none`}>
          {title}
        </h1>
        {children}
      </Card>
    </div>
  );
};
