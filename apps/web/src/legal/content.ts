/** One part of a document: a heading, and what is said under it. */
export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
  /** A list that follows the paragraphs, when the section has one. */
  readonly bullets?: readonly string[];
}

/**
 * The text of a legal document, as data. It is rendered by the site and pinned by a test to the version
 * in `@app/shared`: change a word and the test fails until the version moves too (`documents.test.ts`).
 */
export interface LegalDocumentContent {
  readonly title: string;
  /** Two or three lines, before the sections: what this document is, in plain words. */
  readonly summary: string;
  readonly sections: readonly LegalSection[];
}
