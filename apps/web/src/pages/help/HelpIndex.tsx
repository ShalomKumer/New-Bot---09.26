import { useMemo } from 'react';
import { DocumentIndex } from '../../dna/document/DocumentIndex.js';
import type { IndexRow } from '../../dna/document/types.js';
import { HELP_GROUPS } from '../../help/content.js';
import { HELP_INDEX_LABEL, HELP_INDEX_UNIT, questionsWord } from '../../help/pageContent.js';
import { iconOfGroup } from './groupIcons.js';

export interface HelpIndexProps {
  /** The group being read, from 0. */
  readonly active: number;
  /** A group was chosen in the index. */
  readonly onChoose: (index: number) => void;
  /** Where the page's grid puts the index. */
  readonly className?: string;
}

/**
 * The index of the groups, beside the text on a wide screen and a bar that says "קבוצה 2 מתוך 4" on a phone: the index of the legal
 * documents with a picture and the number of questions in each row. The numbers are counted from the content, so a question that
 * moves from one group to another moves its count with it.
 */
export const HelpIndex = ({ active, onChoose, className }: HelpIndexProps) => {
  const headings = useMemo(() => HELP_GROUPS.map((group) => group.heading), []);
  const rows = useMemo<readonly IndexRow[]>(
    () =>
      HELP_GROUPS.map((group) => {
        const GroupIcon = iconOfGroup(group.id);

        return {
          icon: <GroupIcon />,
          count: group.items.length,
          countWords: questionsWord(group.items.length),
        };
      }),
    [],
  );

  return (
    <DocumentIndex
      headings={headings}
      rows={rows}
      active={active}
      onChoose={onChoose}
      unit={HELP_INDEX_UNIT}
      label={HELP_INDEX_LABEL}
      {...(className === undefined ? {} : { className })}
    />
  );
};
