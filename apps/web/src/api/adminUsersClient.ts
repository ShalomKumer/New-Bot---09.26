import type { LegalStanding, UserRole, UserStatus } from '@app/shared';
import type { HttpClient } from './http.js';

/** One person as the operator sees them: what support needs, never a secret (the API allowlists it). */
export interface AdminUserSummary {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly emailVerified: boolean;
  readonly twoFactorEnabled: boolean;
  /** How the account can sign in. */
  readonly signIn: { readonly password: boolean; readonly google: boolean };
  readonly termsVersion: string | null;
  readonly privacyVersion: string | null;
  /** Both documents accepted in the version in force. When false the product is closed to them. */
  readonly legalCurrent: boolean;
  readonly botCount: number;
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
}

export interface AdminConsentRow {
  readonly document: string;
  readonly version: string;
  readonly via: string;
  /** Only for the risk disclosure: the exchange of the bot it was accepted for. */
  readonly exchange: string | null;
  readonly at: string;
}

export interface AdminBotRow {
  readonly id: string;
  readonly strategyName: string | null;
  readonly exchange: string;
  readonly accountLabel: string;
  readonly status: string;
  readonly pauseReason: string | null;
  readonly accountUsable: boolean;
  readonly lastTradeAt: string | null;
  readonly createdAt: string;
}

export interface AdminEventRow {
  readonly action: string;
  readonly outcome: string;
  readonly ip: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly reason: string | null;
  readonly at: string;
}

export interface AdminUserList {
  readonly users: readonly AdminUserSummary[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

export interface AdminUserDetail {
  readonly user: AdminUserSummary;
  readonly consents: readonly AdminConsentRow[];
  readonly bots: readonly AdminBotRow[];
  readonly events: readonly AdminEventRow[];
  /** Which sections hold only the newest of more rows than are shown. */
  readonly truncated: {
    readonly consents: boolean;
    readonly bots: boolean;
    readonly events: boolean;
  };
}

export interface ListAdminUsersQuery {
  /** The start of an address, or a whole id. Left out when empty. */
  readonly q?: string;
  readonly status?: UserStatus;
  /** `pending`: has a document to accept (the product is closed to them); `current`: has none. */
  readonly legal?: LegalStanding;
  readonly cursor?: string;
}

/** The operator's window on the people who have an account. Read only: nothing here changes anyone. */
export interface AdminUsersClient {
  listUsers(query: ListAdminUsersQuery): Promise<AdminUserList>;
  getUser(id: string): Promise<AdminUserDetail>;
}

export interface AdminUsersClientOptions {
  readonly http: HttpClient;
}

/** Builds the client of the operator's window on the people who have an account: each method is one call of the API. */
export const createAdminUsersClient = ({ http }: AdminUsersClientOptions): AdminUsersClient => ({
  listUsers: (query) => {
    const params = new URLSearchParams();
    if (query.q !== undefined && query.q !== '') params.set('q', query.q);
    if (query.status !== undefined) params.set('status', query.status);
    if (query.legal !== undefined) params.set('legal', query.legal);
    if (query.cursor !== undefined) params.set('cursor', query.cursor);
    const search = params.toString();
    return http.request<AdminUserList>(`/api/admin/users${search === '' ? '' : `?${search}`}`, {
      method: 'GET',
    });
  },
  getUser: (id) =>
    http.request<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'GET',
    }),
});
