import { AlertTriangleIcon } from '../../dna/icons/icons.js';
import type { HelpItem } from '../../help/content.js';

export interface StopBoxProps {
  readonly item: HelpItem;
  /** Where the page's grid puts the box. */
  readonly className?: string;
}

/** The id of the box's heading: the box is a region named by it, and it is not one of the sections the index follows. */
const STOP_HEADING_ID = 'help-stop';

/**
 * The answer people need when everything goes wrong, first on the page and in the serious zone's note (docs/design/help-contact.md,
 * rule 4): a 2 px edge in `ink` and a warning icon, no character, no tilt. It is the same answer that used to sit in the group of the
 * bots, with its words unchanged; the page does not repeat it below.
 */
export const StopBox = ({ item, className = '' }: StopBoxProps) => (
  <section
    aria-labelledby={STOP_HEADING_ID}
    className={`flex min-w-0 flex-col gap-3 rounded-card border-2 border-ink bg-surface px-6 py-5.5 text-ink ${className}`.trim()}
  >
    <div className="flex items-center gap-3">
      <AlertTriangleIcon className="size-7 flex-none" />
      <h2 id={STOP_HEADING_ID} className="text-section font-semibold">
        {item.question}
      </h2>
    </div>
    {item.answer.map((paragraph) => (
      <p key={paragraph} className="leading-(--lh-read)">
        {paragraph}
      </p>
    ))}
  </section>
);
