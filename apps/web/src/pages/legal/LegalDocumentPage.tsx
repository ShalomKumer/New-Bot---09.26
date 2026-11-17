import type { LegalDocument } from '@app/shared';
import { DocumentPage } from '../../dna/document/DocumentPage.js';
import { DRAFT_NOTICE, LEGAL_DOCUMENTS } from '../../legal/documents.js';
import { versionDateLabel } from '../../lib/versionDate.js';

export interface LegalDocumentPageProps {
  readonly document: LegalDocument;
}

/**
 * A legal document, open to everyone: the terms, the privacy policy or the risk disclosure, in the layout of every document of the
 * site (docs/design/legal.md). The risk disclosure's summary is the serious zone's note; the words of all three are the text of
 * `legal/`, shown whole.
 */
export const LegalDocumentPage = ({ document }: LegalDocumentPageProps) => {
  const { version, content } = LEGAL_DOCUMENTS[document];

  return (
    <DocumentPage
      title={content.title}
      published={{ dateTime: version, label: versionDateLabel(version) }}
      notice={DRAFT_NOTICE}
      summary={content.summary}
      summaryTone={document === 'risk' ? 'serious' : 'plain'}
      sections={content.sections}
    />
  );
};
