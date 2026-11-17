import { Fragment } from 'react';
import { splitDraftBlanks } from '../../lib/draftBlanks.js';

export interface DraftTextProps {
  readonly text: string;
  /** Whether the blanks are marked: while the text is a draft (`DRAFT_NOTICE`), and not once a lawyer's text replaces it. */
  readonly marked: boolean;
}

/**
 * A text of a document, with each blank of the draft in butter (docs/design/legal.md, rule 3): a `<mark>`, the brackets stay in
 * the words, and the ink on it is the fixed one (the theme's own ink on butter would not hold its contrast in dark). Every word
 * is the text of the document, so a screen reader reads the same sentence the eye sees.
 */
export const DraftText = ({ text, marked }: DraftTextProps) => {
  if (!marked) return <>{text}</>;

  return (
    <>
      {splitDraftBlanks(text).map((part, index) =>
        part.blank ? (
          <mark
            key={index}
            className="box-decoration-clone rounded-sm bg-butter px-1 text-fixed-ink"
          >
            {part.text}
          </mark>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
};
