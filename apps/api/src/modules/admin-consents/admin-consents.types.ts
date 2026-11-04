import type { AccountLegalDocument } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import type { RequestMeta } from '../auth/auth.types.js';

/** How the accounts stand on one document. `accepted + older + never` is every account counted. */
export interface DocumentCounts {
  /** Accepted the version in force. */
  readonly accepted: number;
  /** Accepted a version, but not the one in force. */
  readonly older: number;
  /** Never accepted anything (a Google account that has not passed the accept screen). */
  readonly never: number;
  /** Who accepted which version last, newest first. Only a version of the shape the product writes. */
  readonly versions: readonly { readonly version: string; readonly count: number }[];
}

/** The bots, by the risk disclosure on record for each. `current + older + none = total`. */
export interface BotRiskCounts {
  readonly total: number;
  readonly current: number;
  readonly older: number;
  readonly none: number;
}

/** The consents report: counts only, never a person. */
export interface ConsentsReport {
  /** The versions in force: what "accepted" is measured against. */
  readonly current: { readonly terms: string; readonly privacy: string; readonly risk: string };
  readonly accounts: {
    readonly total: number;
    /** Nothing to accept: the product is open to them. */
    readonly open: number;
    /** At least one document to accept: the product is closed to them until they do. */
    readonly closed: number;
  };
  readonly documents: Readonly<Record<AccountLegalDocument, DocumentCounts>>;
  readonly bots: { readonly all: BotRiskCounts; readonly running: BotRiskCounts };
  readonly evidence: {
    /** Accounts that say they accepted a version, and have no row of the consents to show for it. */
    readonly accountsWithoutProof: number;
  };
}

/** The operator's report on who accepted which version of the legal documents. */
export interface AdminConsentsService {
  /** The report; the look is recorded BEFORE it is answered and awaited. */
  report(adminId: string, meta: RequestMeta): Promise<ConsentsReport>;
}

/** What `createAdminConsentsService` is built from. */
export interface AdminConsentsDependencies {
  readonly logger: Logger;
}

/** A row of the accounts grouped by what they remember: a version, or nothing. */
export interface AccountGroup {
  readonly _id: Partial<Record<AccountLegalDocument, string | null>>;
  readonly count: number;
}
