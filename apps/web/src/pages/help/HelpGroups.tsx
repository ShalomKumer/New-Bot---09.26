import { memo } from 'react';
import { sectionHeadingId, sectionId } from '../../dna/document/types.js';
import { Card } from '../../dna/ui/surfaces/Card.js';
import { HELP_GROUPS, HELP_SERIOUS_IDS } from '../../help/content.js';
import { HelpAnswer } from './HelpAnswer.js';
import { iconOfGroup } from './groupIcons.js';

/**
 * The text of the page: a card for each group, its picture and name above it, its questions inside with their answers open. The
 * groups carry the ids the index follows (`sectionId`, `sectionHeadingId`), and each heading is focusable, so that a choice in the
 * index lands the keyboard and a screen reader on it. A heading and no landmark per group, as in the documents: four labelled
 * regions would crowd the list of landmarks. It never changes while the page is read, so the reader's place, which does, cannot draw
 * it again.
 */
export const HelpGroups = memo(({ className = '' }: { readonly className?: string }) => (
  <div className={`flex min-w-0 flex-col gap-(--sp-section) ${className}`.trim()}>
    {HELP_GROUPS.map((group, index) => {
      const GroupIcon = iconOfGroup(group.id);

      return (
        <section key={group.id} id={sectionId(index)} className="flex min-w-0 flex-col gap-3">
          <h2
            id={sectionHeadingId(index)}
            tabIndex={-1}
            className="document-heading flex items-center gap-2.5 text-section font-semibold outline-none"
          >
            <GroupIcon className="text-brand" />
            <span>{group.heading}</span>
          </h2>
          <Card className="gap-0 px-5.5 py-1">
            {group.items.map((item) => (
              <HelpAnswer key={item.id} item={item} serious={HELP_SERIOUS_IDS.has(item.id)} />
            ))}
          </Card>
        </section>
      );
    })}
  </div>
));
