import type { LegalDocument } from '@app/shared';
import { Alert } from '../../components/ui/Alert.js';
import { Layout } from '../../components/layout/Layout.js';
import type { LegalSection } from '../../legal/content.js';
import { DRAFT_NOTICE, LEGAL_DOCUMENTS } from '../../legal/documents.js';

/** "10 באוקטובר 2026". The version is a calendar date, so no time zone may shift it. */
const dateOf = (version: string): string =>
  new Date(`${version}T00:00:00Z`).toLocaleDateString('he-IL', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The sections of a document, each under its own heading; a section's list follows its paragraphs. */
export const LegalSections = ({ sections }: { readonly sections: readonly LegalSection[] }) =>
  sections.map((section) => (
    // A heading per section, and no landmark: a document of fifteen sections would otherwise be
    // fifteen "regions" in a screen reader's landmark list.
    <section key={section.heading}>
      <h2 className="mb-3 text-xl font-semibold">{section.heading}</h2>
      <div className="flex flex-col gap-3 leading-7">
        {section.paragraphs.map((text) => (
          <p key={text}>{text}</p>
        ))}
        {section.bullets !== undefined && (
          <ul role="list" className="list-disc ps-6">
            {section.bullets.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  ));

export interface LegalDocumentPageProps {
  readonly document: LegalDocument;
}

/** A legal document, open to everyone: the terms, the privacy policy or the risk disclosure. */
export const LegalDocumentPage = ({ document }: LegalDocumentPageProps) => {
  const { version, content } = LEGAL_DOCUMENTS[document];

  return (
    <Layout title={content.title} maxWidth="lg">
      {DRAFT_NOTICE !== null && <Alert tone="info">{DRAFT_NOTICE}</Alert>}
      <p className="text-sm text-ink-muted">
        נוסח מיום <time dateTime={version}>{dateOf(version)}</time>
      </p>
      <p>{content.summary}</p>

      <LegalSections sections={content.sections} />
    </Layout>
  );
};
