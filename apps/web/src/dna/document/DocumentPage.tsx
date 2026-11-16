import { useMemo } from 'react';
import { hasDraftBlank } from '../../lib/draftBlanks.js';
import { PageShell } from '../shell/PageShell.js';
import { DocumentHead, type DocumentHeadProps } from './DocumentHead.js';
import { DocumentIndex } from './DocumentIndex.js';
import { DocumentText } from './DocumentText.js';
import type { DocumentSection } from './types.js';
import { useSectionInView } from './useSectionInView.js';

export interface DocumentPageProps extends Omit<DocumentHeadProps, 'hasBlank'> {
  readonly sections: readonly DocumentSection[];
}

/** Every text of a document in one string: to learn whether it has a blank, nothing else. */
const wholeText = (summary: string, sections: readonly DocumentSection[]): string =>
  [summary, ...sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])])].join(
    '\n',
  );

/**
 * A page that is a long document (docs/design/legal.md): the site's frame, the head, and a grid of the index and the text. One
 * layout for every document of the site (the terms, the privacy policy, the risk disclosure, the accessibility statement), with
 * plain links and anchors; following the reader is an addition. There is no character, sticker, tilt or tape on it. The grid is
 * never a scroll container, or the index could not stay (`position: sticky`).
 */
export const DocumentPage = ({ sections, ...head }: DocumentPageProps) => {
  const markBlanks = head.notice !== null;

  return (
    <PageShell title={head.title}>
      <DocumentHead
        {...head}
        hasBlank={markBlanks && hasDraftBlank(wholeText(head.summary, sections))}
      />
      {/* Keyed by the title: the router keeps this component mounted when one document replaces another, and the reader's place in
          the first must not carry over to the second (a bar saying "section 12 of 9"). */}
      <DocumentBody key={head.title} sections={sections} markBlanks={markBlanks} />
    </PageShell>
  );
};

/**
 * The grid of the index and the text, and the reader's place that joins them. The place changes as the reader scrolls, so it lives
 * here and not above: only the index is drawn again for it, never the text (which is also the same object every time).
 */
const DocumentBody = ({
  sections,
  markBlanks,
}: {
  readonly sections: readonly DocumentSection[];
  readonly markBlanks: boolean;
}) => {
  const [active, setActive] = useSectionInView(sections.length);
  const headings = useMemo(() => sections.map((section) => section.heading), [sections]);

  return (
    <div
      data-document
      className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[900px]:grid-cols-[280px_minmax(0,1fr)] min-[900px]:gap-8"
    >
      <DocumentIndex headings={headings} active={active} onChoose={setActive} />
      <DocumentText sections={sections} markBlanks={markBlanks} />
    </div>
  );
};
