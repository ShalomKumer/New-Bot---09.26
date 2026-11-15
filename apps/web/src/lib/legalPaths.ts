import type { LegalDocument } from '@app/shared';

/** Where each legal document is read. */
export const LEGAL_PATHS: Readonly<Record<LegalDocument, string>> = {
  terms: '/legal/terms',
  privacy: '/legal/privacy',
  risk: '/legal/risk',
};
