import type { HttpClient } from './http.js';

/** How the accounts stand on one document. `accepted + older + never` is every account counted. */
export interface AdminDocumentCounts {
  /** Accepted the version in force. */
  readonly accepted: number;
  /** Accepted a version, but not the one in force. */
  readonly older: number;
  /** Never accepted anything. */
  readonly never: number;
  /** Who accepted which version last, newest first. */
  readonly versions: readonly { readonly version: string; readonly count: number }[];
}

/** The bots by the risk disclosure on record for each. `current + older + none = total`. */
export interface AdminBotRiskCounts {
  readonly total: number;
  readonly current: number;
  readonly older: number;
  readonly none: number;
}

/** The operator's report on the documents in force: counts only - nobody is named in it. */
export interface AdminConsentsReport {
  /** The versions in force: what "accepted" is measured against. */
  readonly current: { readonly terms: string; readonly privacy: string; readonly risk: string };
  readonly accounts: {
    readonly total: number;
    /** Nothing to accept: the product is open to them. */
    readonly open: number;
    /** A document to accept: the product is closed to them until they do. */
    readonly closed: number;
  };
  readonly documents: {
    readonly terms: AdminDocumentCounts;
    readonly privacy: AdminDocumentCounts;
  };
  readonly bots: { readonly all: AdminBotRiskCounts; readonly running: AdminBotRiskCounts };
  readonly evidence: {
    /** Accounts that say they accepted a version and have no row of the consents to show for it. */
    readonly accountsWithoutProof: number;
  };
}

/** The operator's window on the consents. Read only: nothing here changes anyone. */
export interface AdminConsentsClient {
  getReport(): Promise<AdminConsentsReport>;
}

export interface AdminConsentsClientOptions {
  readonly http: HttpClient;
}

/** Builds the client of the consents report for the operator: one call, counts only. */
export const createAdminConsentsClient = ({
  http,
}: AdminConsentsClientOptions): AdminConsentsClient => ({
  getReport: () => http.request<AdminConsentsReport>('/api/admin/consents', { method: 'GET' }),
});
