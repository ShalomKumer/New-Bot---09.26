import { Types } from 'mongoose';
import { NotFoundError } from '../../../platform/http/errors.js';
import { describeDevice } from '../../account/devices/device-label.js';
import { AuditLogModel } from '../../audit/audit-log.model.js';
import type { AuditService } from '../../audit/audit.service.js';
import { BotModel } from '../../bots/bot.model.js';
import { ConnectionModel } from '../../connections/connection.model.js';
import { ConsentModel } from '../../legal/consent.model.js';
import { UserModel } from '../../users/user.model.js';
import { EVENTS_LIMIT, SECTION_LIMIT } from '../admin-users.constants.js';
import { iso, reasonOf, summaryOf } from '../admin-users.helpers.js';
import { USER_PROJECTION, type RawUser } from '../admin-users.projection.js';
import { OBJECT_ID_PATTERN } from '../admin-users.schemas.js';
import type { AdminUsersService } from '../admin-users.types.js';

export interface ViewUserDependencies {
  readonly audit: AuditService;
}

/**
 * One person's page: their summary, consents, bots and recent security events, each section cut at a fixed size and
 * saying so. Named fields only; the look (or the miss) is recorded BEFORE the answer and awaited.
 */
export const createViewUser =
  ({ audit }: ViewUserDependencies): AdminUsersService['get'] =>
  async (adminId, id, meta) => {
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
  };
