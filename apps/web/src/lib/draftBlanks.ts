/** One stretch of a draft's text: plain words, or a blank that the operator or the lawyer still has to fill. */
export interface DraftPart {
  readonly blank: boolean;
  readonly text: string;
}

// A blank is a pair of square brackets with no bracket inside (`[שם מלא של המפעיל - למילוי]`); an unclosed `[` is only a letter.
const BLANK = /\[[^[\]]*\]/g;

/**
 * Cuts a text into plain parts and blanks, in order, so a draft can mark its blanks (docs/design/legal.md, round 1: they are
 * marked in butter until the text a lawyer approved replaces them). The brackets stay inside the blank: the words a person reads
 * and the words a screen reader says are the text of the document, unchanged. Joining the parts gives back the text.
 */
export const splitDraftBlanks = (text: string): readonly DraftPart[] => {
  const parts: DraftPart[] = [];
  let from = 0;
  for (const match of text.matchAll(BLANK)) {
    if (match.index > from) parts.push({ blank: false, text: text.slice(from, match.index) });
    parts.push({ blank: true, text: match[0] });
    from = match.index + match[0].length;
  }
  if (from < text.length) parts.push({ blank: false, text: text.slice(from) });
  return parts;
};

/** Whether a text has a blank in it: the line that explains the mark is shown only where the document has one. */
export const hasDraftBlank = (text: string): boolean =>
  splitDraftBlanks(text).some((part) => part.blank);
