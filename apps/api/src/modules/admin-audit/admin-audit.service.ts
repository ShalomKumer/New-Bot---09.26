import { Types, type QueryFilter } from 'mongoose';
import type { AuditAction, AuditOutcome } from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { describeDevice } from '../account/devices/device-label.js';
import { AuditLogModel, type AuditLog } from '../audit/audit-log.model.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { UserModel } from '../users/user.model.js';
import { AUDIT_PAGE_SIZE, CURSOR_PATTERN, type ListAuditQuery } from './admin-audit.schemas.js';

/** Only a short reason of the shape the product writes (`wrong_password`) is ever shown. */
const REASON_PATTERN = /^[a-z0-9_]{1,60}$/;
/** A target is shown only as what the product writes: a kind (`user`) and an id or an exchange's name. */
const TARGET_TYPE_PATTERN = /^[a-z_]{1,30}$/;
const TARGET_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/** The order of the log, and of every index it is read through: newest first, the id breaking a tie. */
export const AUDIT_SORT = { createdAt: -1, _id: -1 } as const;

/**
 * The ONLY fields of an entry that leave the database for the operator's window. The free-form
 * `metadata` is read for its `reason` and nothing else (it can hold another person's address, an
 * exchange's own ids, a session's family), and the raw User-Agent is read only to be turned into two
 * short fixed names. Add a field only after reading `docs/admin.md` and extending the tripwire test.
 */
export const AUDIT_PROJECTION =
  'action outcome actorUserId targetType targetId ip userAgent createdAt metadata.reason';

/**
 * The ONLY field of an account read for the page: the address of the account an entry was made under. Each
 * field here must be one the personal-data map allows to be given back (a test ties them), like the people
 * window's projection.
 */
export const ACTOR_PROJECTION = 'email';

export interface AdminAuditRow {
  readonly id: string;
  readonly at: string;
  readonly action: AuditAction;
  readonly outcome: AuditOutcome;
  /** Whose account the entry was made under; `email` is `null` when that account no longer exists. */
  readonly actor: { readonly id: string; readonly email: string | null } | null;
  /** What it was about, when that is a kind and an id the product writes. */
  readonly target: { readonly type: string; readonly id: string } | null;
  readonly ip: string | null;
  /** Read from the stored User-Agent as two short fixed names; the raw text is never the answer. */
  readonly browser: string | null;
  readonly os: string | null;
  readonly reason: string | null;
}

export interface AdminAuditPage {
  readonly entries: readonly AdminAuditRow[];
  /** The cursor of the next page, or `null` on the last. */
  readonly nextCursor: string | null;
}

export interface AdminAuditService {
  list(adminId: string, query: ListAuditQuery, meta: RequestMeta): Promise<AdminAuditPage>;
}

export interface AdminAuditDependencies {
  readonly logger: Logger;
}

/**
 * What the filters ask of the database. Exported so a test can ask the database HOW it would answer
 * (`explain`): every combination the screen offers must be an index walk in the order of the log.
 */
export const filterOf = (query: ListAuditQuery): QueryFilter<AuditLog> => {
  const clauses: QueryFilter<AuditLog>[] = [];
  if (query.action !== undefined) clauses.push({ action: query.action });
  if (query.outcome !== undefined) clauses.push({ outcome: query.outcome });
  if (query.actor !== undefined) clauses.push({ actorUserId: new Types.ObjectId(query.actor) });
  if (query.target !== undefined) clauses.push({ targetType: 'user', targetId: query.target });
  if (query.from !== undefined || query.to !== undefined) {
    clauses.push({
      createdAt: {
        ...(query.from !== undefined ? { $gte: query.from } : {}),
        ...(query.to !== undefined ? { $lt: query.to } : {}),
      },
    });
  }
  const place = query.cursor === undefined ? null : CURSOR_PATTERN.exec(query.cursor);
  if (place !== null) {
    const time = new Date(Number(place[1]));
    clauses.push({
      $or: [
        { createdAt: { $lt: time } },
        { createdAt: time, _id: { $lt: new Types.ObjectId(place[2]) } },
      ],
    });
  }
  return clauses.length === 0 ? {} : { $and: clauses };
};

/**
 * The page the database is asked for: the one query `list` runs, exported so a test can ask the database HOW
 * it would answer it (`explain`) - the query itself, not a copy of it.
 */
export const pageOf = (query: ListAuditQuery) =>
  AuditLogModel.find(filterOf(query))
    .select(AUDIT_PROJECTION)
    .sort(AUDIT_SORT)
    .limit(AUDIT_PAGE_SIZE + 1);

/** The short `reason` of a log entry's free-form metadata if it has one of the shape the product writes; nothing else of the metadata is returned. */
const reasonOf = (metadata: unknown): string | null => {
  if (typeof metadata !== 'object' || metadata === null) return null;
  const reason = (metadata as Record<string, unknown>)['reason'];
  return typeof reason === 'string' && REASON_PATTERN.test(reason) ? reason : null;
};

/** Builds the operator's view of the security log: read only, and every look is recorded before it is answered. */
export const createAdminAuditService = ({ logger }: AdminAuditDependencies): AdminAuditService => {
  const audit = createAuditService(logger);

  return {
    /** One page of the log, newest first, built from named fields; the look is recorded before the answer. */
    async list(adminId, query, meta) {
      // One more than a page, to know whether there is a next one.
      const found = await pageOf(query).lean();
      const page = found.slice(0, AUDIT_PAGE_SIZE);
      const last = page.at(-1);

      // The address of each account the page was made under: one query for the whole page, the address
      // alone (nothing else of an account is selected).
      const actorIds = [
        ...new Set(page.flatMap((row) => (row.actorUserId ? [row.actorUserId.toString()] : []))),
      ];
      const owners =
        actorIds.length === 0
          ? []
          : await UserModel.find({ _id: { $in: actorIds.map((id) => new Types.ObjectId(id)) } })
              .select(ACTOR_PROJECTION)
              .lean();
      const emailOf = new Map(owners.map((owner) => [owner._id.toString(), owner.email]));

      // Written BEFORE the answer, and awaited, like every look at other people's data: a look that
      // cannot be recorded does not happen. Each person the look is about is the target of an entry of
      // its own (one person, one entry; two different persons, two), so "who looked at this person"
      // finds every look - the one that named them as the account AND the one that named them as what
      // the entries were about.
      const people = [...new Set([query.actor, query.target].filter((id) => id !== undefined))];
      const look = {
        action: 'admin.audit_list' as const,
        actorUserId: adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: {
          action: query.action ?? null,
          outcome: query.outcome ?? null,
          from: query.from?.toISOString() ?? null,
          to: query.to?.toISOString() ?? null,
          byPerson: query.actor !== undefined,
          aboutPerson: query.target !== undefined,
          paged: query.cursor !== undefined,
          returned: page.length,
        },
      };
      await Promise.all(
        people.length === 0
          ? [audit.recordStrict(look)]
          : people.map((id) => audit.recordStrict({ ...look, targetType: 'user', targetId: id })),
      );

      return {
        entries: page.map((row): AdminAuditRow => {
          const device = describeDevice(row.userAgent);
          const actorId = row.actorUserId?.toString();
          return {
            id: row._id.toString(),
            at: row.createdAt.toISOString(),
            action: row.action as AuditAction,
            outcome: row.outcome,
            actor:
              actorId === undefined ? null : { id: actorId, email: emailOf.get(actorId) ?? null },
            target:
              typeof row.targetType === 'string' &&
              TARGET_TYPE_PATTERN.test(row.targetType) &&
              typeof row.targetId === 'string' &&
              TARGET_ID_PATTERN.test(row.targetId)
                ? { type: row.targetType, id: row.targetId }
                : null,
            ip: row.ip ?? null,
            browser: device.browser,
            os: device.os,
            reason: reasonOf(row.metadata),
          };
        }),
        nextCursor:
          found.length > AUDIT_PAGE_SIZE && last !== undefined
            ? `${String(last.createdAt.getTime())}_${last._id.toString()}`
            : null,
      };
    },
  };
};
