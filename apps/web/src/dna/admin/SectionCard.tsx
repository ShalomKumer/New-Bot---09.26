import { useId, type ReactNode } from 'react';
import { Card } from '../ui/surfaces/Card.js';

/** One card of an operator's screen (a report, a person's page): a clean card that is a region named by its own heading (a heading of level 2, under the page's title). */
export const SectionCard = ({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) => {
  const headingId = useId();

  return (
    <Card as="section" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-section font-semibold">
        {title}
      </h2>
      {children}
    </Card>
  );
};
