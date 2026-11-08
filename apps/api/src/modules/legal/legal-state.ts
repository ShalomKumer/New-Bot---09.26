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

/** The field of the account that remembers the version accepted last for this document. */
export const versionFieldOf = (
  document: AccountLegalDocument,
): 'termsVersion' | 'privacyVersion' => (document === 'terms' ? 'termsVersion' : 'privacyVersion');

/** The version this account says it accepted last for the document, or nothing. */
const acceptedVersion = (flags: LegalFlags, document: AccountLegalDocument) =>
  flags[versionFieldOf(document)];

/**
 * The documents this account still has to accept: the ones whose accepted version is not the current
 * one - never accepted, or accepted before the text moved. Equality, not "at least": a version nobody
 * published is not an acceptance of anything.
 */
export const legalPendingOf = (flags: LegalFlags): AccountLegalDocument[] =>
  ACCOUNT_LEGAL_DOCUMENTS.filter(
    (document) => acceptedVersion(flags, document) !== CURRENT_LEGAL_VERSIONS[document],
  );

/**
 * `legalPendingOf` as a question to the database: the accounts that still have a document to accept. An
 * account with a version missing or different, for ANY account document, matches - `$ne` also matches an
 * absent field. Built from the same list and the same versions, and tied to `legalPendingOf` by a test, so
 * the operator's filter and the gate cannot say different things.
 */
export const legalPendingFilter = (): Record<string, unknown> => ({
  $or: ACCOUNT_LEGAL_DOCUMENTS.map((document) => ({
    [versionFieldOf(document)]: { $ne: CURRENT_LEGAL_VERSIONS[document] },
  })),
});

/** The accounts with nothing to accept: every account document in the version in force. */
export const legalCurrentFilter = (): Record<string, unknown> => ({
  $and: ACCOUNT_LEGAL_DOCUMENTS.map((document) => ({
    [versionFieldOf(document)]: CURRENT_LEGAL_VERSIONS[document],
  })),
});
