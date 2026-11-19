import { useState, type ReactNode } from 'react';
import { DocumentIndex } from './DocumentIndex.js';
import { sectionId } from './types.js';
import { useSectionInView } from './useSectionInView.js';

export interface IndexedSection {
  /** Stays the same while the page lives: the card's name in the code. */
  readonly key: string;
  /** The card's name in the index (the same words as its heading). */
  readonly title: string;
  /** The card itself: a `SettingsCard`, whose heading takes focus when the card is chosen in the index. */
  readonly content: ReactNode;
}

export interface IndexedSectionsProps {
  /** The start of this group's ids (`details`): two groups on one page never share an id. */
  readonly idPrefix: string;
  /** The name of the index's navigation ("חלקי החשבון"). */
  readonly label: string;
  /** The word before "N מתוך M" in the bar of a phone ("קטע"). */
  readonly unit: string;
  /** Whether the group is the one on show: the index starts again from its first card each time it is. */
  readonly selected: boolean;
  readonly sections: readonly IndexedSection[];
}

/**
 * The cards of one tab with the index beside them (docs/design/account.md, round 1 and rule 1): a column of 220 px from 900 px that
 * stays while the cards scroll, one bar that stays at the top of the screen below it. It follows the reader, and starts from the first
 * card when its tab is chosen. A group with a single card gets no index - it would be a link that leads nowhere. Each card sits in a
 * box with the id the index and the reader's place use; the card is the caller's (`SettingsCard`), so a card that is also shown alone
 * keeps its own region and heading. `data-document` is what the stylesheet of the documents finds the page by.
 */
export const IndexedSections = ({
  idPrefix,
  label,
  unit,
  selected,
  sections,
}: IndexedSectionsProps) => {
  const [active, setActive] = useSectionInView(sections.length, idPrefix);
  // The reader's place is of the tab that was last on show: when the tab is chosen again it starts over (set while drawing, not in an
  // effect, so the first frame is already the right one).
  const [wasSelected, setWasSelected] = useState(selected);
  if (selected !== wasSelected) {
    setWasSelected(selected);
    if (selected) setActive(0);
  }

  const indexed = sections.length > 1;

  return (
    <div
      data-document
      className={`grid grid-cols-[minmax(0,1fr)] items-start gap-4 ${indexed ? 'min-[900px]:grid-cols-[220px_minmax(0,1fr)] min-[900px]:gap-x-8' : ''}`.trim()}
    >
      {indexed && (
        <DocumentIndex
          headings={sections.map((section) => section.title)}
          active={active}
          onChoose={setActive}
          unit={unit}
          label={label}
          idPrefix={idPrefix}
        />
      )}
      <div className="flex min-w-0 flex-col gap-(--sp-section)">
        {sections.map((section, index) => (
          <div key={section.key} id={sectionId(index, idPrefix)} className="min-w-0">
            {section.content}
          </div>
        ))}
      </div>
    </div>
  );
};
