import type { LegalDocument } from '@app/shared';

/** Where each document is read. */
export const LEGAL_PATHS: Readonly<Record<LegalDocument, string>> = {
  terms: '/legal/terms',
  privacy: '/legal/privacy',
  risk: '/legal/risk',
};

export interface LegalLinkProps {
  readonly document: LegalDocument;
  readonly children: string;
}

/**
 * A link to a document from inside a form: it opens in another tab, so what the person typed is
 * still there when they come back, and it says so to a screen reader.
 */
export const LegalLink = ({ document, children }: LegalLinkProps) => (
  <a
    href={LEGAL_PATHS[document]}
    target="_blank"
    rel="noopener noreferrer"
    className="font-medium text-accent underline underline-offset-4"
  >
    {children} <span className="sr-only">(נפתח בלשונית חדשה)</span>
  </a>
);
