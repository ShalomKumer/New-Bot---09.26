import type { AccountLegalDocument, LegalDocument } from '@app/shared';

/** Where each legal document is read. */
export const LEGAL_PATHS: Readonly<Record<LegalDocument, string>> = {
  terms: '/legal/terms',
  privacy: '/legal/privacy',
  risk: '/legal/risk',
};

/** How a sentence names each document of the account ("...ל<תנאי השימוש>"), where the person agrees to it. */
export const ACCOUNT_DOCUMENT_NAMES: Readonly<Record<AccountLegalDocument, string>> = {
  terms: 'תנאי השימוש',
  privacy: 'מדיניות הפרטיות',
};

/** The accessibility statement (iron rule A6): a page of the site's own, in the layout of the documents, linked from every foot. */
export const ACCESSIBILITY_PATH = '/accessibility';
