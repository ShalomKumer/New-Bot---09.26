import { CURRENT_LEGAL_VERSIONS, type LegalDocument } from '@app/shared';
import type { LegalDocumentContent } from './content.js';
import { PRIVACY } from './privacy.js';
import { RISK } from './risk.js';
import { TERMS } from './terms.js';

export interface LegalDocumentView {
  readonly document: LegalDocument;
  /** The version in force (`CURRENT_LEGAL_VERSIONS`): what a person who ticks the box accepts. */
  readonly version: string;
  readonly content: LegalDocumentContent;
}

const view = (document: LegalDocument, content: LegalDocumentContent): LegalDocumentView => ({
  document,
  version: CURRENT_LEGAL_VERSIONS[document],
  content,
});

export const LEGAL_DOCUMENTS: Readonly<Record<LegalDocument, LegalDocumentView>> = {
  terms: view('terms', TERMS),
  privacy: view('privacy', PRIVACY),
  risk: view('risk', RISK),
};

/** The versions of the account documents on screen: what registering or accepting sends. */
export const shownAccountVersions = () => ({
  terms: LEGAL_DOCUMENTS.terms.version,
  privacy: LEGAL_DOCUMENTS.privacy.version,
});

/**
 * Shown above every document while its text is a draft. Removed (set to null) when the text that a
 * lawyer approved replaces it - and the versions move with that text.
 */
export const DRAFT_NOTICE: string | null =
  'טיוטה לבדיקת עורך דין. המסמך עוד לא אושר סופית ואינו מהווה ייעוץ משפטי.';
