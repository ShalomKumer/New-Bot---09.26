import { useId, type ReactNode } from 'react';
import { Card } from '../ui/surfaces/Card.js';

/**
 * One card of an operator's screen (a report, a person's page): a clean card that is a region named by its own heading. The heading is of
 * level 2 under the page's title; 3 where another heading stands between (the gallery).
 */
export const SectionCard = ({
  title,
  headingLevel = 2,
  children,
}: {
  readonly title: string;
  readonly headingLevel?: 2 | 3;
  readonly children: ReactNode;
}) => {
  const headingId = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  return (
    <Card as="section" aria-labelledby={headingId}>
      <Heading id={headingId} className="text-section font-semibold">
        {title}
      </Heading>
      {children}
    </Card>
  );
};
