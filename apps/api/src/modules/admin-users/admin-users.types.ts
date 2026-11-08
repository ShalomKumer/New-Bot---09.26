import type { UserRole, UserStatus } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import type { RequestMeta } from '../auth/auth.types.js';
import type { ListUsersQuery } from './admin-users.schemas.js';

/** One person as the operator's list shows them: a closed list of fields, built by `summaryOf`. */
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
  /** Both documents accepted in the version in force: false means the product is closed to them. */
  readonly legalCurrent: boolean;
  readonly botCount: number;
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
}

/** One consent on a person's page: what was accepted, in which version, and how. */
export interface AdminConsentRow {
  readonly document: string;
  readonly version: string;
  readonly via: string;
  /** Only for the risk disclosure: the exchange of the bot it was accepted for. */
  readonly exchange: string | null;
  readonly at: string;
}

/** One of a person's bots on their page: named fields only, never a key or an identifier of the sub-account. */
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

/** One security event on a person's page: the action, how it ended, and the device in two short fixed names. */
export interface AdminEventRow {
  readonly action: string;
  readonly outcome: string;
  readonly ip: string | null;
  /** Read from the stored User-Agent as two short fixed names; the raw text is never the answer. */
  readonly browser: string | null;
  readonly os: string | null;
  readonly reason: string | null;
  readonly at: string;
}

/** A page of the people list. */
export interface AdminUserList {
  readonly users: readonly AdminUserSummary[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

/** One person's page: their summary and three sections, each with its own flag for being cut. */
export interface AdminUserDetail {
  readonly user: AdminUserSummary;
  readonly consents: readonly AdminConsentRow[];
  readonly bots: readonly AdminBotRow[];
  readonly events: readonly AdminEventRow[];
  /** Which sections hold only the newest of more rows than are shown (one row more is read to know). */
  readonly truncated: {
    readonly consents: boolean;
    readonly bots: boolean;
    readonly events: boolean;
  };
}

/** The operator's window on the people who have an account: read only, every look recorded before it is answered. */
export interface AdminUsersService {
  /** One page of people, filtered; the search text is never written to the log. */
  list(adminId: string, query: ListUsersQuery, meta: RequestMeta): Promise<AdminUserList>;
  /** One person's page; a miss is recorded as a look too. */
  get(adminId: string, id: string, meta: RequestMeta): Promise<AdminUserDetail>;
}

/** What `createAdminUsersService` is built from. */
export interface AdminUsersDependencies {
  readonly logger: Logger;
}
