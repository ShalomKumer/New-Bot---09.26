import { useId, type ReactNode } from 'react';
import { Card } from './Card.js';

export interface SettingsCardProps {
  /** The card's name: its heading, and the name of the region for a screen reader. */
  readonly title: string;
  /** The picture before the heading (a Tabler icon, drawn in `brand`). */
  readonly icon: ReactNode;
  /** 2 under the page's title; 3 where another heading stands between (the gallery). */
  readonly headingLevel?: 2 | 3;
  readonly className?: string;
  readonly children: ReactNode;
}

/**
 * One card of a page of settings (docs/design/account.md, round 1): a clean card with its picture and heading above the content.
 * It is a region named by its heading, and the heading takes focus when the card is chosen in the index of its tab
 * (`data-section-heading` is how the index finds it; it is focusable for that and draws no ring of its own).
 */
export const SettingsCard = ({
  title,
  icon,
  headingLevel = 2,
  className = '',
  children,
}: SettingsCardProps) => {
  const headingId = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <Card as="section" aria-labelledby={headingId} className={className}>
      <Heading
        id={headingId}
        tabIndex={-1}
        data-section-heading
        className="document-heading flex items-center gap-2.5 text-section font-semibold outline-none"
      >
        {icon}
        <span>{title}</span>
      </Heading>
      {children}
    </Card>
  );
};
