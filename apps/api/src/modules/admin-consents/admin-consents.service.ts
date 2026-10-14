import {
  ACCOUNT_LEGAL_DOCUMENTS,
  connectionIsLive,
  connectionStatusSchema,
  CURRENT_LEGAL_VERSIONS,
  legalVersionSchema,
  type AccountLegalDocument,
} from '@app/shared';
import type { Logger } from '../../platform/logger.js';
import { createAuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../auth/auth.service.js';
import { ConnectionModel } from '../connections/connection.model.js';
import { ConsentModel } from '../legal/consent.model.js';
import { legalPendingOf, versionFieldOf } from '../legal/legal-state.js';
import { UserModel } from '../users/user.model.js';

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

export interface AdminConsentsService {
  report(adminId: string, meta: RequestMeta): Promise<ConsentsReport>;
}

export interface AdminConsentsDependencies {
  readonly logger: Logger;
}

/** A row of the accounts grouped by what they remember: a version, or nothing. */
interface AccountGroup {
  readonly _id: Partial<Record<AccountLegalDocument, string | null>>;
  readonly count: number;
}

/** A bot that runs: the product's own definition (`connectionIsLive`), for a status read from the database. */
const isLive = (status: string): boolean => {
  const known = connectionStatusSchema.safeParse(status);
  return known.success && connectionIsLive(known.data);
};

/** A look that hangs is an error, not a request that never ends: nobody waits on a count for long. */
const MAX_TIME_MS = 15_000;

const emptyBots = (): { total: number; current: number; older: number; none: number } => ({
  total: 0,
  current: 0,
  older: 0,
  none: 0,
});

/** True for a version of the shape the product writes (a date): the only kind that is ever named. */
const isVersion = (value: unknown): value is string =>
  typeof value === 'string' && legalVersionSchema.safeParse(value).success;

const documentsOf = (groups: readonly AccountGroup[]): ConsentsReport['documents'] => {
  const stat = (document: AccountLegalDocument): DocumentCounts => {
    let accepted = 0;
    let older = 0;
    let never = 0;
    const named = new Map<string, number>();
    for (const { _id, count } of groups) {
      const version = _id[document] ?? null;
      if (version === null) never += count;
      else if (version === CURRENT_LEGAL_VERSIONS[document]) accepted += count;
      else older += count;
      if (isVersion(version)) named.set(version, (named.get(version) ?? 0) + count);
    }
    return {
      accepted,
      older,
      never,
      versions: [...named]
        .map(([version, count]) => ({ version, count }))
        // Dates of one fixed shape: plain comparison, the same on every host (no locale's collation).
        .sort((a, b) => (a.version < b.version ? 1 : a.version > b.version ? -1 : 0)),
    };
  };
  return { terms: stat('terms'), privacy: stat('privacy') };
};

export const createAdminConsentsService = ({
  logger,
}: AdminConsentsDependencies): AdminConsentsService => {
  const audit = createAuditService(logger);

  /** What each account remembers, grouped: one pass over the accounts, a few rows back. */
  const accountGroups = (): Promise<AccountGroup[]> =>
    UserModel.aggregate<AccountGroup>([
      // An account being deleted is going away: it is neither open nor closed.
      { $match: { status: { $ne: 'closing' } } },
      {
        $group: {
          _id: Object.fromEntries(
            ACCOUNT_LEGAL_DOCUMENTS.map((document) => [document, `$${versionFieldOf(document)}`]),
          ),
          count: { $sum: 1 },
        },
      },
    ]).option({ maxTimeMS: MAX_TIME_MS });

  /**
   * The accounts that remember a version with no row of the consents for that document and version -
   * `docs/legal.md`, "Looking at the evidence", as a count. Each lookup is by the unique index of the
   * consents (user, document, version), so it reads one row, not the collection.
   */
  const withoutProof = async (): Promise<number> => {
    const [row] = await UserModel.aggregate<{ count: number }>([
      {
        $match: {
          status: { $ne: 'closing' },
          $or: ACCOUNT_LEGAL_DOCUMENTS.map((document) => ({
            [versionFieldOf(document)]: { $type: 'string' },
          })),
        },
      },
      ...ACCOUNT_LEGAL_DOCUMENTS.map((document) => ({
        $lookup: {
          from: ConsentModel.collection.name,
          let: { u: '$_id', v: `$${versionFieldOf(document)}` },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$userId', '$$u'] },
                    { $eq: ['$document', document] },
                    { $eq: ['$version', '$$v'] },
                  ],
                },
              },
            },
            { $limit: 1 },
            { $project: { _id: 1 } },
          ],
          as: `${document}Proof`,
        },
      })),
      {
        $match: {
          $or: ACCOUNT_LEGAL_DOCUMENTS.map((document) => ({
            [versionFieldOf(document)]: { $type: 'string' },
            [`${document}Proof`]: { $size: 0 },
          })),
        },
      },
      { $count: 'count' },
    ]).option({ maxTimeMS: MAX_TIME_MS });
    return row?.count ?? 0;
  };

  /** The bots by the risk disclosure on record for each: the current one, an older one, or none. */
  const botsByRisk = async (): Promise<ConsentsReport['bots']> => {
    const [byStatus, byRisk] = await Promise.all([
      ConnectionModel.aggregate<{ _id: string; count: number }>([
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).option({ maxTimeMS: MAX_TIME_MS }),
      // One row per bot that has any risk row, whether it has the version in force; the rows of a bot
      // that was deleted find no bot and are dropped (the evidence stays, the bot is gone).
      ConsentModel.aggregate<{ _id: { status: string; current: number }; count: number }>([
        { $match: { document: 'risk', connectionId: { $exists: true } } },
        {
          $group: {
            _id: '$connectionId',
            current: {
              $max: { $cond: [{ $eq: ['$version', CURRENT_LEGAL_VERSIONS.risk] }, 1, 0] },
            },
          },
        },
        {
          $lookup: {
            from: ConnectionModel.collection.name,
            localField: '_id',
            foreignField: '_id',
            pipeline: [{ $project: { status: 1 } }],
            as: 'bot',
          },
        },
        { $unwind: '$bot' },
        { $group: { _id: { status: '$bot.status', current: '$current' }, count: { $sum: 1 } } },
      ]).option({ maxTimeMS: MAX_TIME_MS }),
    ]);

    const all = emptyBots();
    const running = emptyBots();
    for (const { _id: status, count } of byStatus) {
      all.total += count;
      if (isLive(status)) running.total += count;
    }
    for (const { _id, count } of byRisk) {
      const kind = _id.current === 1 ? 'current' : 'older';
      all[kind] += count;
      if (isLive(_id.status)) running[kind] += count;
    }
    // Counted in two queries, so a bot deleted between them must not make a count below zero.
    for (const counts of [all, running]) {
      counts.none = Math.max(0, counts.total - counts.current - counts.older);
    }
    return { all, running };
  };

  return {
    async report(adminId, meta) {
      const [groups, bots, accountsWithoutProof] = await Promise.all([
        accountGroups(),
        botsByRisk(),
        withoutProof(),
      ]);
      let total = 0;
      let open = 0;
      for (const { _id, count } of groups) {
        total += count;
        // The gate's own rule (`requireLegalConsent`), not a copy of it that could drift.
        if (
          legalPendingOf({ termsVersion: _id.terms ?? null, privacyVersion: _id.privacy ?? null })
            .length === 0
        )
          open += count;
      }

      // Written BEFORE the answer, and awaited: a look that cannot be recorded does not happen.
      await audit.recordStrict({
        action: 'admin.consents_report',
        actorUserId: adminId,
        ip: meta.ip,
        userAgent: meta.userAgent,
        metadata: { accounts: total, closed: total - open },
      });
      return {
        current: {
          terms: CURRENT_LEGAL_VERSIONS.terms,
          privacy: CURRENT_LEGAL_VERSIONS.privacy,
          risk: CURRENT_LEGAL_VERSIONS.risk,
        },
        accounts: { total, open, closed: total - open },
        documents: documentsOf(groups),
        bots,
        evidence: { accountsWithoutProof },
      };
    },
  };
};
