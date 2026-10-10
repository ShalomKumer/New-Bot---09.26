import {
  ACCOUNT_LEGAL_DOCUMENTS,
  CURRENT_LEGAL_VERSIONS,
  type AccountLegalDocument,
} from '@app/shared';

/** What an account remembers of its acceptances: the version of each document it accepted last. */
export interface LegalFlags {
  readonly termsVersion?: string | null | undefined;
  readonly privacyVersion?: string | null | undefined;
}

const acceptedVersion = (flags: LegalFlags, document: AccountLegalDocument) =>
  document === 'terms' ? flags.termsVersion : flags.privacyVersion;

/**
 * The documents this account still has to accept: the ones whose accepted version is not the current
 * one - never accepted, or accepted before the text moved. Equality, not "at least": a version nobody
 * published is not an acceptance of anything.
 */
export const legalPendingOf = (flags: LegalFlags): AccountLegalDocument[] =>
  ACCOUNT_LEGAL_DOCUMENTS.filter(
    (document) => acceptedVersion(flags, document) !== CURRENT_LEGAL_VERSIONS[document],
  );
