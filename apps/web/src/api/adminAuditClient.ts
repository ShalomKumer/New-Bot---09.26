import type { AuditAction, AuditOutcome } from '@app/shared';
import type { HttpClient } from './http.js';

/**
 * One entry of the security log as the operator sees it: what the API allowlists (the free-form detail and
 * the raw browser text never come). `action` is a plain string on purpose - an entry written by a newer
 * (or an older) API is shown as it came, never hidden.
 */
export interface AdminAuditEntry {
  readonly id: string;
  readonly at: string;
  readonly action: string;
  readonly outcome: string;
  /** Whose account the entry was made under; `email` is `null` when that account no longer exists. */
  readonly actor: { readonly id: string; readonly email: string | null } | null;
  /** What it was about, when that is a kind and an id the product writes. */
  readonly target: { readonly type: string; readonly id: string } | null;
  readonly ip: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly reason: string | null;
}

export interface AdminAuditPage {
  readonly entries: readonly AdminAuditEntry[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

export interface ListAdminAuditQuery {
  readonly action?: AuditAction;
  readonly outcome?: AuditOutcome;
  /** The account the entries were made under. */
  readonly actor?: string;
  /** The person the entries were about: who looked at them. */
  readonly target?: string;
  /** A moment as `Date#toISOString` writes it. `from` is included, `to` is not. */
  readonly from?: string;
  readonly to?: string;
  readonly cursor?: string;
}

/** The operator's window on the security log. Read only: nothing here changes an entry. */
export interface AdminAuditClient {
  listAudit(query: ListAdminAuditQuery): Promise<AdminAuditPage>;
}

export interface AdminAuditClientOptions {
  readonly http: HttpClient;
}

/** Builds the client of the security log for the operator: one call, with the filters of the page as its query. */
export const createAdminAuditClient = ({ http }: AdminAuditClientOptions): AdminAuditClient => ({
  listAudit: (query) => {
    const params = new URLSearchParams();
    for (const key of ['action', 'outcome', 'actor', 'target', 'from', 'to', 'cursor'] as const) {
      const value = query[key];
      if (value !== undefined && value !== '') params.set(key, value);
    }
    const search = params.toString();
    return http.request<AdminAuditPage>(`/api/admin/audit${search === '' ? '' : `?${search}`}`, {
      method: 'GET',
    });
  },
});
