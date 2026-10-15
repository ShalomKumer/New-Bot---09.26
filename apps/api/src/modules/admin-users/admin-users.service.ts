import { Types } from 'mongoose';
import type { UserRole, UserStatus } from '@app/shared';
import { NotFoundError } from '../../platform/http/errors.js';
import type { Logger } from '../../platform/logger.js';
import { describeDevice } from '../account/devices/device-label.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { BotModel } from '../bots/bot.model.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { ConsentModel } from '../legal/consent.model.js';
import { legalCurrentFilter, legalPendingFilter, legalPendingOf } from '../legal/legal-state.js';
import { UserModel } from '../users/user.model.js';
import { OBJECT_ID_PATTERN, USERS_PAGE_SIZE, type ListUsersQuery } from './admin-users.schemas.js';

/** The most consents and bots shown on one person's page, and the most recent security events. */
const SECTION_LIMIT = 100;
const EVENTS_LIMIT = 50;

/** Only a short reason of the shape the product writes (`wrong_password`) is ever shown. */
const REASON_PATTERN = /^[a-z0-9_]{1,60}$/;

/**
 * The ONLY fields of an account that leave the database for the operator's window. An aggregation
 * with an inclusion `$project` returns nothing that is not listed, whatever the schema selects by
 * default - and whether there is a password or a Google sign-in is computed here, so the hash itself
 * never reaches the server's memory. Add a field here only after classifying it
 * (`personal-data-map.ts`) and extending the tripwire in `admin-users.routes.test.ts`.
 */
export const USER_PROJECTION = {
  email: 1,
  emailVerified: 1,
  displayName: 1,
  role: 1,
  status: 1,
  twoFactorEnabled: 1,
  termsVersion: 1,
  privacyVersion: 1,
  lastLoginAt: 1,
  createdAt: 1,
  hasPassword: { $eq: [{ $type: '$passwordHash' }, 'string'] },
  hasGoogle: { $eq: [{ $type: '$googleId' }, 'string'] },
} as const;

interface RawUser {
  readonly _id: Types.ObjectId;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly displayName: string;
  readonly role: UserRole;
  readonly status: UserStatus;
  readonly twoFactorEnabled: boolean;
  readonly termsVersion?: string;
  readonly privacyVersion?: string;
  readonly lastLoginAt?: Date;
  readonly createdAt: Date;
  readonly hasPassword: boolean;
  readonly hasGoogle: boolean;
}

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
  /** Read from the stored User-Agent as two short fixed names; the raw text is never the answer. */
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
  /** Which sections hold only the newest of more rows than are shown (one row more is read to know). */
  readonly truncated: {
    readonly consents: boolean;
    readonly bots: boolean;
    readonly events: boolean;
  };
}

export interface AdminUsersService {
  list(adminId: string, query: ListUsersQuery, meta: RequestMeta): Promise<AdminUserList>;
  get(adminId: string, id: string, meta: RequestMeta): Promise<AdminUserDetail>;
}

export interface AdminUsersDependencies {
  readonly logger: Logger;
}

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const iso = (date: Date | null | undefined): string | null =>
  date === undefined || date === null ? null : date.toISOString();

const reasonOf = (metadata: unknown): string | null => {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const reason = (metadata as Record<string, unknown>)['reason'];
  return typeof reason === 'string' && REASON_PATTERN.test(reason) ? reason : null;
};

const summaryOf = (raw: RawUser, botCount: number): AdminUserSummary => ({
  id: raw._id.toString(),
  email: raw.email,
  displayName: raw.displayName,
  role: raw.role,
  status: raw.status,
  emailVerified: raw.emailVerified,
  twoFactorEnabled: raw.twoFactorEnabled,
  signIn: { password: raw.hasPassword, google: raw.hasGoogle },
  termsVersion: raw.termsVersion ?? null,
  privacyVersion: raw.privacyVersion ?? null,
  // The gate's own rule (`requireLegalConsent`): nothing pending. Not a copy of it that could drift.
  legalCurrent: legalPendingOf(raw).length === 0,
  botCount,
  createdAt: raw.createdAt.toISOString(),
  lastLoginAt: iso(raw.lastLoginAt),
});

/** How many bots each of these people has: one query for a whole page, not one per row. */
const botCountsOf = async (ids: readonly Types.ObjectId[]): Promise<Map<string, number>> => {
  if (ids.length === 0) return new Map();
  const rows = await ConnectionModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { userId: { $in: ids } } },
    { $group: { _id: '$userId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), row.count]));
};

export const createAdminUsersService = ({ logger }: AdminUsersDependencies): AdminUsersService => {
  const audit = createAuditService(logger);

  return {
    async list(adminId, query, meta) {
      const clauses: Record<string, unknown>[] = [];
      if (query.q !== undefined) {
        const byAddress = { email: { $regex: `^${escapeRegex(query.q)}` } };
        clauses.push(
          OBJECT_ID_PATTERN.test(query.q)
            ? { $or: [{ _id: new Types.ObjectId(query.q) }, byAddress] }
            : byAddress,
        );
      }
      if (query.status !== undefined) clauses.push({ status: query.status });
      if (query.legal !== undefined) {
        clauses.push(query.legal === 'pending' ? legalPendingFilter() : legalCurrentFilter());
        // The consents report does not count an account that is being deleted, so neither does this list
        // when asked about the documents: the number on the report and the people behind it are the same.
        clauses.push({ status: { $ne: 'closing' } });
      }
      if (query.cursor !== undefined)
        clauses.push({ _id: { $lt: new Types.ObjectId(query.cursor) } });

      // One more than a page, to know whether there is a next one.
      const found = await UserModel.aggregate<RawUser>([
        { $match: clauses.length === 0 ? {} : { $and: clauses } },
        { $sort: { _id: -1 } },
        { $limit: USERS_PAGE_SIZE + 1 },
        { $project: USER_PROJECTION },
      ]);
      const page = found.slice(0, USERS_PAGE_SIZE);
      const last = page.at(-1);
      const counts = await botCountsOf(page.map((row) => row._id));

      // What was typed in the search is NOT recorded: it is somebody's address, and the log is kept.
      // Written BEFORE the answer, and awaited: a look that cannot be recorded does not happen (the
      // data is dropped and the request fails), because the record is what makes a stolen admin
      // session visible afterwards.
      await audit.recordStrict({
        action: 'admin.users_list',
        actorUserId: adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: {
          searched: query.q !== undefined,
          status: query.status ?? null,
          legal: query.legal ?? null,
          returned: page.length,
        },
      });
      return {
        users: page.map((row) => summaryOf(row, counts.get(row._id.toString()) ?? 0)),
        nextCursor:
          found.length > USERS_PAGE_SIZE && last !== undefined ? last._id.toString() : null,
      };
    },

    async get(adminId, id, meta) {
      const wanted = id.toLowerCase();
      // A miss is a look too, recorded the same way before it is answered.
      const missing = async (): Promise<never> => {
        await audit.recordStrict({
          action: 'admin.user_view',
          outcome: 'failure',
          actorUserId: adminId,
          ip: meta.ip,
          userAgent: meta.userAgent,
          // Only an id of the right shape is written down: the rest is whatever was typed in the URL.
          ...(OBJECT_ID_PATTERN.test(wanted) ? { targetType: 'user', targetId: wanted } : {}),
          metadata: { reason: 'not_found' },
        });
        throw new NotFoundError('User not found');
      };
      if (!OBJECT_ID_PATTERN.test(wanted)) return missing();

      const _id = new Types.ObjectId(wanted);
      const [raw] = await UserModel.aggregate<RawUser>([
        { $match: { _id } },
        { $project: USER_PROJECTION },
      ]);
      if (raw === undefined) return missing();

      // One row more than is shown, to know whether there are more: a section never claims to be
      // complete when it is cut, and never claims to be cut when it is not.
      const [consentRows, connectionRows, eventRows] = await Promise.all([
        ConsentModel.find({ userId: _id })
          .select('document version via exchange createdAt')
          .sort({ createdAt: -1, _id: -1 })
          .limit(SECTION_LIMIT + 1)
          .lean(),
        // Named fields only: the keys and the sub-account's own identifiers are never selected.
        ConnectionModel.find({ userId: _id })
          .select(
            'botId account.exchange account.label account.isUsable status pauseReason lastTradeAt createdAt',
          )
          .sort({ createdAt: -1, _id: -1 })
          .limit(SECTION_LIMIT + 1)
          .lean(),
        // Sorted by time alone, which the index `{ actorUserId, createdAt, _id }` serves as a prefix: the
        // database walks the account's entries newest first and stops at 51 (which anyone can add to - a
        // failed sign-in is logged under the account it tried).
        AuditLogModel.find({ actorUserId: _id })
          .select('action outcome ip userAgent createdAt metadata.reason')
          .sort({ createdAt: -1 })
          .limit(EVENTS_LIMIT + 1)
          .lean(),
      ]);
      const consents = consentRows.slice(0, SECTION_LIMIT);
      const connections = connectionRows.slice(0, SECTION_LIMIT);
      const events = eventRows.slice(0, EVENTS_LIMIT);
      const botsTruncated = connectionRows.length > SECTION_LIMIT;
      const [botCount, strategies] = await Promise.all([
        // Counted only when the list is cut; otherwise it is the rows just read.
        botsTruncated
          ? ConnectionModel.countDocuments({ userId: _id })
          : Promise.resolve(connections.length),
        BotModel.find({ _id: { $in: connections.map((c) => c.botId) } })
          .select('name')
          .lean(),
      ]);
      const strategyNames = new Map(strategies.map((s) => [s._id.toString(), s.name]));

      await audit.recordStrict({
        action: 'admin.user_view',
        actorUserId: adminId,
        targetType: 'user',
        targetId: wanted,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return {
        truncated: {
          consents: consentRows.length > SECTION_LIMIT,
          bots: botsTruncated,
          events: eventRows.length > EVENTS_LIMIT,
        },
        user: summaryOf(raw, botCount),
        consents: consents.map((c) => ({
          document: c.document,
          version: c.version,
          via: c.via,
          exchange: c.exchange ?? null,
          at: c.createdAt.toISOString(),
        })),
        bots: connections.map((c) => ({
          id: c._id.toString(),
          strategyName: strategyNames.get(c.botId.toString()) ?? null,
          exchange: c.account.exchange,
          accountLabel: c.account.label,
          status: c.status,
          pauseReason: c.pauseReason ?? null,
          accountUsable: c.account.isUsable,
          lastTradeAt: iso(c.lastTradeAt),
          createdAt: c.createdAt.toISOString(),
        })),
        events: events.map((e) => {
          const device = describeDevice(e.userAgent);
          return {
            action: e.action,
            outcome: e.outcome,
            ip: e.ip ?? null,
            browser: device.browser,
            os: device.os,
            reason: reasonOf(e.metadata),
            at: e.createdAt.toISOString(),
          };
        }),
      };
    },
  };
};
