import { useId } from 'react';
import type { LegalDocument } from '@app/shared';
import { LEGAL_PATHS } from '../../lib/legalPaths.js';

export interface LegalLinkProps {
  readonly document: LegalDocument;
  readonly children: string;
}

/**
 * A link to a document from inside a form: it opens in another tab, so what the person typed is still there when they come back. That
 * is said to a screen reader as the link's description, not inside its name - the name of the box it sits in would otherwise repeat it
 * for every link. It is told from the sentence by its colour and its underline, and its target is 44 px high (rule 8 of docs/design.md).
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
        className="relative font-medium text-link underline underline-offset-4 after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-['']"
      >
        {children}
      </a>
      <span id={hintId} hidden>
        נפתח בלשונית חדשה
      </span>
    </>
  );
};
