import { useId } from 'react';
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
 * still there when they come back. That is said to a screen reader as the link's description, not
 * inside its name - the name of the box it sits in would otherwise repeat it for every link.
 */
export const LegalLink = ({ document, children }: LegalLinkProps) => {
  const hintId = useId();

  return (
    <>
      <a
        href={LEGAL_PATHS[document]}
        target="_blank"
        rel="noopener noreferrer"
        aria-describedby={hintId}
        className="font-medium text-accent underline underline-offset-4"
      >
        {children}
      </a>
      <span id={hintId} hidden>
        נפתח בלשונית חדשה
      </span>
    </>
  );
};
