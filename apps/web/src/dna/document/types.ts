/** One part of a document: a heading, and what is said under it (the same shape as a section of `legal/content.ts`). */
export interface DocumentSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  /** A list that follows the paragraphs, when the section has one. */
  readonly bullets?: readonly string[];
}

/** The id of the section `index` (from 0): the target of its link in the index and the element the reader's place is read from. */
export const sectionId = (index: number): string => `section-${index + 1}`;

/** The id of the heading of section `index`: where focus lands after a choice in the index. */
export const sectionHeadingId = (index: number): string => `${sectionId(index)}-heading`;
