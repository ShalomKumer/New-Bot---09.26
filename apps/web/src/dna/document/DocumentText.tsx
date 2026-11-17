import { memo } from 'react';
import { Card } from '../ui/surfaces/Card.js';
import { Num } from '../ui/Num.js';
import { DraftText } from './DraftText.js';
import { sectionHeadingId, sectionId, type DocumentSection } from './types.js';

export interface DocumentTextProps {
  readonly sections: readonly DocumentSection[];
  /** Whether the blanks of a draft are marked. */
  readonly markBlanks: boolean;
}

/**
 * The text of a document (docs/design/legal.md, round 1): one card, and in it each section as a green number and a heading, its
 * paragraphs, and its list when it has one, a hairline between sections. Every word is on the page, none behind a click. The text is
 * read at the body size with the long line of 1.7 (rule 4 of that document). The heading is focusable, so that a choice in the
 * index lands the keyboard and a screen reader on it, and it clears the bars that stay at the top while the page is read.
 */
export const DocumentText = memo(({ sections, markBlanks }: DocumentTextProps) => (
  <Card as="article" className="gap-0 py-2">
    {sections.map((section, index) => (
      // A heading per section and no landmark: a document of sixteen sections would otherwise be sixteen regions in a landmark list.
      <section
        key={index}
        id={sectionId(index)}
        className="border-t border-line py-6 first:border-t-0"
      >
        <h2
          id={sectionHeadingId(index)}
          tabIndex={-1}
          className="document-heading mb-3 flex items-baseline gap-3 text-section font-semibold outline-none"
        >
          <Num>
            <span className="text-brand">{index + 1}</span>
          </Num>{' '}
          <span>
            <DraftText text={section.heading} marked={markBlanks} />
          </span>
        </h2>
        <div className="flex flex-col gap-3 leading-(--lh-read)">
          {section.paragraphs.map((text, at) => (
            <p key={at}>
              <DraftText text={text} marked={markBlanks} />
            </p>
          ))}
          {section.bullets !== undefined && (
            <ul role="list" className="list-disc space-y-2 ps-6">
              {section.bullets.map((text, at) => (
                <li key={at}>
                  <DraftText text={text} marked={markBlanks} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    ))}
  </Card>
));
