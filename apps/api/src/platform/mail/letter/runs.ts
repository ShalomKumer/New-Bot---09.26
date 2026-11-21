import type { Line, Run } from './letter.types.js';

/** Bold words: a clause a skimmer must meet, or a name. */
export const strong = (text: string): Run => ({ kind: 'strong', text });

/** Words that stay left to right and may break anywhere: an address, a brand. */
export const ltr = (text: string): Run => ({ kind: 'ltr', text });

/** A paragraph: a string is the mail's own words, a run stays as it is. */
export const line = (...parts: readonly (string | Run)[]): Line =>
  parts.map((part) => (typeof part === 'string' ? { kind: 'text', text: part } : part));

/** The words of a paragraph without any markup, for the plain-text twin. */
export const plainOf = (paragraph: Line): string => paragraph.map((run) => run.text).join('');

/** Whitespace, line breaks included, collapsed: a name never adds a line to a subject or to the plain text. */
export const singleLine = (value: string): string => value.replace(/\s+/g, ' ').trim();
