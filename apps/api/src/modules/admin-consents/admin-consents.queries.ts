import { ACCOUNT_LEGAL_DOCUMENTS, CURRENT_LEGAL_VERSIONS } from '@app/shared';
import { ConnectionModel } from '../connections/connection.model.js';
import { ConsentModel } from '../legal/consent.model.js';
import { versionFieldOf } from '../legal/legal-state.js';
import { UserModel } from '../users/user.model.js';
import { isLive, emptyBots } from './admin-consents.helpers.js';
import type { AccountGroup, ConsentsReport } from './admin-consents.types.js';

/** A look that hangs is an error, not a request that never ends: nobody waits on a count for long. */
export const MAX_TIME_MS = 15_000;

/** What each account remembers, grouped: one pass over the accounts, a few rows back. */
export const accountGroups = (): Promise<AccountGroup[]> =>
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
export const withoutProof = async (): Promise<number> => {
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
export const botsByRisk = async (): Promise<ConsentsReport['bots']> => {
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
