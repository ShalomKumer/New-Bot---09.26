import type { ReactNode } from 'react';

/**
 * What a row of the index carries besides the heading when the parts are not numbered sections but groups with a picture (the help
 * page): the picture at the start and how many questions are in the group.
 */
export interface IndexRow {
  readonly icon: ReactNode;
  readonly count: number;
  /** The count in words, for a screen reader ("4 שאלות"): the figure drawn beside the row is decoration. */
  readonly countWords: string;
}

/** One part of a document: a heading, and what is said under it (the same shape as a section of `legal/content.ts`). */
export interface DocumentSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  /** A list that follows the paragraphs, when the section has one. */
  readonly bullets?: readonly string[];
}

/** What the ids of a document's sections start with. A page that holds several documents at once (the account's tabs) gives each its own. */
export const SECTION_ID_PREFIX = 'section';

/** The id of the section `index` (from 0): the target of its link in the index and the element the reader's place is read from. */
export const sectionId = (index: number, prefix: string = SECTION_ID_PREFIX): string =>
  `${prefix}-${index + 1}`;

/** The id of the heading of section `index`: where focus lands after a choice in the index. */
export const sectionHeadingId = (index: number, prefix: string = SECTION_ID_PREFIX): string =>
  `${sectionId(index, prefix)}-heading`;
