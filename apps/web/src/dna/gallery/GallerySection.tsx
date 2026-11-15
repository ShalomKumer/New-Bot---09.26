import { useId } from 'react';
import type { ReactNode } from 'react';

/** One section of the gallery: a heading in the display face, an optional note under it, and what it shows. */
export const GallerySection = ({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note?: string;
  readonly children: ReactNode;
}) => {
  const id = useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="font-display text-section">
        {title}
      </h2>
      {note !== undefined && <p className="max-w-prose text-small text-muted">{note}</p>}
      {children}
    </section>
  );
};
